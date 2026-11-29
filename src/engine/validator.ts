import { evaluateMappingConfiguration, suggestColumnMappings } from './columnMapper';
import {
  ALL_USER_DATA_FIELDS,
  ISO_4217_CURRENCIES,
  META_SPEC_REFERENCE,
  NON_WEB_ACTION_SOURCES,
  STANDARD_META_EVENTS,
  STRONG_MATCH_USER_FIELDS,
  type MetaFieldKey,
  type NonWebActionSource,
} from './metaSpec';
import { normalizeAndPrepareUserField } from './normalizer';
import { maskGenericIdentifier, maskValueForField } from './redaction';
import { parseEventTimestamp } from './timestampParser';
import type {
  FieldDiagnostic,
  MappingSuggestion,
  MetaServerEvent,
  ParsedDataset,
  PreflightConfig,
  PreparedFieldTrace,
  RowValidationStatus,
  ValidatedRow,
  ValidationReport,
} from './types';

const ARRAY_WRAPPED_USER_FIELDS = new Set<MetaFieldKey>([
  'em',
  'ph',
  'fn',
  'ln',
  'ge',
  'db',
  'ct',
  'st',
  'zp',
  'country',
  'external_id',
]);

const STANDARD_EVENTS_LOWER_MAP = new Map<string, string>(
  STANDARD_META_EVENTS.map((ev) => [ev.toLowerCase(), ev])
);

function parseMonetaryValue(raw: string): { valid: boolean; numeric: number | null; warning?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, numeric: null };
  }

  // Reject values containing currency letters or invalid text (allow common leading symbol $, €, £ only if stripped cleanly? Better: strip standard currency symbol + thousands commas if unambiguous, or reject malformed strings like "USD 100" / "abc")
  const cleaned = trimmed.replace(/^[$€£¥]\s*/, '').replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, numeric: null };
  }

  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, numeric: null };
  }

  const warning =
    trimmed !== cleaned
      ? 'Currency symbols or thousands separators were stripped to produce a JSON number.'
      : undefined;

  return {
    valid: true,
    numeric: Math.round(num * 10000) / 10000,
    warning,
  };
}

export async function validateDataset(
  dataset: ParsedDataset,
  config: PreflightConfig,
  precomputedSuggestions?: MappingSuggestion[]
): Promise<ValidationReport> {
  const suggestions = precomputedSuggestions ?? suggestColumnMappings(dataset);
  const mappingSummary = evaluateMappingConfiguration(dataset, suggestions, config);
  const referenceNowUnix = config.referenceNowUnix ?? Math.floor(Date.now() / 1000);
  const hashCache = new Map<string, string>();

  // Build reverse lookup: MetaFieldKey -> sourceHeader(s)
  const fieldToHeaders = new Map<MetaFieldKey, string[]>();
  for (const header of dataset.headers) {
    const target = config.columnMappings[header];
    if (target) {
      const list = fieldToHeaders.get(target) ?? [];
      list.push(header);
      fieldToHeaders.set(target, list);
    }
  }

  // Structural row errors indexed by 1-based rowNumber
  const structuralByRow = new Map<number, string[]>();
  for (const issue of dataset.structuralIssues) {
    if (issue.rowNumber && issue.rowNumber > 0 && issue.severity === 'error') {
      const list = structuralByRow.get(issue.rowNumber) ?? [];
      list.push(issue.message);
      structuralByRow.set(issue.rowNumber, list);
    }
  }

  // Pre-scan duplicate event_id occurrences across dataset
  const eventIdHeader = fieldToHeaders.get('event_id')?.[0];
  const eventIdRowsMap = new Map<string, number[]>();
  if (eventIdHeader) {
    dataset.rows.forEach((row, idx) => {
      const rawId = (row[eventIdHeader] ?? '').trim();
      if (rawId) {
        const list = eventIdRowsMap.get(rawId) ?? [];
        list.push(idx + 1);
        eventIdRowsMap.set(rawId, list);
      }
    });
  }

  // Track composite fingerprints when event_id is missing so identical accidental rows get a warning
  const compositeFingerprintRows = new Map<string, number[]>();

  const validatedRows: ValidatedRow[] = [];

  for (let idx = 0; idx < dataset.rows.length; idx++) {
    const row = dataset.rows[idx];
    const rowNumber = idx + 1;
    const sourceLineNumber = dataset.rowLineNumbers[idx] ?? idx + 2;
    const diagnostics: FieldDiagnostic[] = [];
    const fieldTraces: PreparedFieldTrace[] = [];

    // 0. Check duplicate destination mapping blocking errors if user forced validation
    for (const dup of mappingSummary.duplicateDestinations) {
      diagnostics.push({
        severity: 'error',
        code: 'DUPLICATE_FIELD_MAPPING',
        targetField: dup.field,
        message: `This field (${dup.field}) is mapped more than once (${dup.headers.join(', ')}).`,
        recommendation: 'Assign each Meta destination field to at most one source column in Mapping.',
      });
    }

    // 0b. Structural CSV issues on this specific row
    const rowStructuralErrors = structuralByRow.get(rowNumber);
    if (rowStructuralErrors) {
      for (const msg of rowStructuralErrors) {
        diagnostics.push({
          severity: 'error',
          code: 'ROW_STRUCTURAL_ERROR',
          targetField: 'row',
          message: msg,
          recommendation: 'Fix unescaped quotes or extra delimiters on this source line in your CSV.',
        });
      }
    }

    // 1. Resolve & validate event_name
    const eventNameHeader =
      config.eventNameMode === 'column' ? fieldToHeaders.get('event_name')?.[0] : undefined;
    const rawEventName =
      config.eventNameMode === 'column'
        ? (eventNameHeader ? row[eventNameHeader] ?? '' : '').trim()
        : config.fixedEventName.trim();

    let resolvedEventName = rawEventName;
    if (!rawEventName) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_EVENT_NAME',
        sourceHeader: eventNameHeader,
        targetField: 'event_name',
        maskedOriginalValue: '',
        message: 'This row has no event name.',
        recommendation: 'Populate the event_name column (e.g., Purchase, Lead) or set a fixed Event Name in Mapping.',
      });
    } else if (rawEventName.length > 50 || /[\r\n\t]/.test(rawEventName)) {
      diagnostics.push({
        severity: 'error',
        code: 'INVALID_EVENT_NAME',
        sourceHeader: eventNameHeader,
        targetField: 'event_name',
        maskedOriginalValue: rawEventName.slice(0, 32),
        message: 'Event name exceeds 50 characters or contains control characters.',
        recommendation: 'Use a standard Meta event name (e.g., Purchase, Lead) or a concise custom event name up to 50 characters.',
      });
    } else {
      const standardCaseMatch = STANDARD_EVENTS_LOWER_MAP.get(rawEventName.toLowerCase());
      if (standardCaseMatch && standardCaseMatch !== rawEventName) {
        diagnostics.push({
          severity: 'warning',
          code: 'NON_STANDARD_EVENT_CASE',
          sourceHeader: eventNameHeader,
          targetField: 'event_name',
          maskedOriginalValue: rawEventName,
          normalizedPreview: standardCaseMatch,
          message: `Event name "${rawEventName}" differs in casing from Meta's standard "${standardCaseMatch}" event.`,
          recommendation: `Normalized to "${standardCaseMatch}" so Meta Events Manager classifies it as the standard event.`,
        });
        resolvedEventName = standardCaseMatch;
      }
    }

    // 2. Resolve & validate action_source
    const actionSourceHeader =
      config.actionSourceMode === 'column' ? fieldToHeaders.get('action_source')?.[0] : undefined;
    const rawActionSource =
      config.actionSourceMode === 'column'
        ? (actionSourceHeader ? row[actionSourceHeader] ?? '' : '').trim()
        : config.fixedActionSource;

    const normalizedActionSource = rawActionSource.toLowerCase().replace(/[\s-]+/g, '_');
    let validActionSource: NonWebActionSource | null = null;

    if (!normalizedActionSource) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_ACTION_SOURCE',
        sourceHeader: actionSourceHeader,
        targetField: 'action_source',
        maskedOriginalValue: '',
        message: 'This event source has not been selected.',
        recommendation: 'Choose a valid non-web action_source such as physical_store, phone_call, email, or system_generated.',
      });
    } else if (normalizedActionSource === 'website') {
      diagnostics.push({
        severity: 'error',
        code: 'WEBSITE_ACTION_SOURCE_OUT_OF_SCOPE',
        sourceHeader: actionSourceHeader,
        targetField: 'action_source',
        maskedOriginalValue: rawActionSource,
        message: 'Action source "website" is outside offline/non-web preflight scope because Meta requires event_source_url and client_user_agent for website events.',
        recommendation: 'Filter website pixel events out of your offline CRM export, or choose the actual offline channel (e.g., physical_store, phone_call, system_generated).',
      });
    } else if ((NON_WEB_ACTION_SOURCES as readonly string[]).includes(normalizedActionSource)) {
      validActionSource = normalizedActionSource as NonWebActionSource;
    } else {
      diagnostics.push({
        severity: 'error',
        code: 'INVALID_ACTION_SOURCE',
        sourceHeader: actionSourceHeader,
        targetField: 'action_source',
        maskedOriginalValue: rawActionSource,
        message: `"${rawActionSource}" is not a supported Meta Conversions API action_source.`,
        recommendation: `Use one of Meta's documented non-web values: ${NON_WEB_ACTION_SOURCES.join(', ')}.`,
      });
    }

    // 3. Resolve & validate event_time
    const eventTimeHeader = fieldToHeaders.get('event_time')?.[0];
    const rawEventTime = eventTimeHeader ? row[eventTimeHeader] ?? '' : '';
    let validUnixTime: number | null = null;
    let eventTimeDisplay = rawEventTime.trim() || '—';

    if (!eventTimeHeader) {
      diagnostics.push({
        severity: 'error',
        code: 'UNMAPPED_EVENT_TIME',
        targetField: 'event_time',
        message: 'No column is mapped to event_time.',
        recommendation: 'Map your conversion date/timestamp column to Event Date / Time (event_time).',
      });
    } else {
      const tsResult = parseEventTimestamp(
        rawEventTime,
        config.dateFormatPreference,
        config.timezone,
        referenceNowUnix,
        validActionSource
      );

      if (!tsResult.valid || tsResult.unixSeconds === null) {
        diagnostics.push({
          severity: 'error',
          code: tsResult.errorCode ?? 'INVALID_EVENT_TIME',
          sourceHeader: eventTimeHeader,
          targetField: 'event_time',
          maskedOriginalValue: rawEventTime.trim(),
          message: tsResult.errorMessage ?? 'The event date format is not recognized.',
          recommendation:
            tsResult.recommendation ??
            'Provide a valid date/time and select the corresponding timezone in Mapping.',
        });
      } else {
        validUnixTime = tsResult.unixSeconds;
        eventTimeDisplay = `${tsResult.unixSeconds} (${tsResult.isoPreview})`;
        fieldTraces.push({
          sourceHeader: eventTimeHeader,
          targetField: 'event_time',
          maskedOriginal: rawEventTime.trim(),
          normalizedMasked: String(tsResult.unixSeconds),
          outputPreview: `${tsResult.unixSeconds} (${tsResult.isoPreview})`,
          wasHashed: false,
          wasAlreadyHashed: false,
        });

        if (tsResult.warningCode && tsResult.warningMessage) {
          diagnostics.push({
            severity: 'warning',
            code: tsResult.warningCode,
            sourceHeader: eventTimeHeader,
            targetField: 'event_time',
            maskedOriginalValue: rawEventTime.trim(),
            normalizedPreview: String(tsResult.unixSeconds),
            message: tsResult.warningMessage,
            recommendation: tsResult.warningRecommendation ?? '',
          });
        }
      }
    }

    // 4. Resolve event_id & duplicate check
    const rawEventId = eventIdHeader ? (row[eventIdHeader] ?? '').trim() : '';
    const maskedEventId = rawEventId ? maskGenericIdentifier(rawEventId) : '—';
    let isDuplicate = false;
    let duplicateGroupRows: number[] | undefined;
    let excludedByDuplicatePolicy = false;

    if (rawEventId) {
      fieldTraces.push({
        sourceHeader: eventIdHeader!,
        targetField: 'event_id',
        maskedOriginal: maskedEventId,
        normalizedMasked: maskedEventId,
        outputPreview: maskedEventId,
        wasHashed: false,
        wasAlreadyHashed: false,
      });

      const matchingRows = eventIdRowsMap.get(rawEventId);
      if (matchingRows && matchingRows.length > 1) {
        isDuplicate = true;
        duplicateGroupRows = matchingRows;
        const firstOccurrenceRow = matchingRows[0];

        if (rowNumber === firstOccurrenceRow) {
          diagnostics.push({
            severity: 'warning',
            code: 'DUPLICATE_EVENT_ID_PRIMARY',
            sourceHeader: eventIdHeader,
            targetField: 'event_id',
            maskedOriginalValue: maskedEventId,
            message: `This event ID appears ${matchingRows.length} times across rows ${matchingRows.join(', ')}. Row ${firstOccurrenceRow} is kept as the primary occurrence.`,
            recommendation:
              config.duplicatePolicy === 'exclude_subsequent'
                ? 'Subsequent rows sharing this event_id are excluded automatically unless you switch Duplicate Policy.'
                : 'Review whether these rows represent retry exports or distinct transactions needing unique event_ids.',
          });
        } else if (config.duplicatePolicy === 'exclude_subsequent') {
          excludedByDuplicatePolicy = true;
          diagnostics.push({
            severity: 'warning',
            code: 'DUPLICATE_EVENT_ID_EXCLUDED',
            sourceHeader: eventIdHeader,
            targetField: 'event_id',
            maskedOriginalValue: maskedEventId,
            message: `This event ID already appeared in row ${firstOccurrenceRow} (all occurrences: rows ${matchingRows.join(', ')}). Excluded to prevent duplicate CAPI submission.`,
            recommendation: 'Keep Duplicate Policy on "Exclude subsequent duplicates" or assign distinct event_ids if these were separate purchases.',
          });
        } else {
          diagnostics.push({
            severity: 'warning',
            code: 'DUPLICATE_EVENT_ID_FLAGGED',
            sourceHeader: eventIdHeader,
            targetField: 'event_id',
            maskedOriginalValue: maskedEventId,
            message: `This event ID appears more than once (rows ${matchingRows.join(', ')}).`,
            recommendation: 'Switch Duplicate Policy to "Exclude subsequent duplicates" or fix duplicate IDs in the source CSV.',
          });
        }
      }
    }

    // 5. Normalize & hash user_data fields
    const userData: Record<string, string | string[]> = {};
    const validUserFieldsPresent = new Set<MetaFieldKey>();
    let primaryHashedIdentifierForFingerprint = '';

    for (const [targetField, headers] of fieldToHeaders.entries()) {
      if (!ALL_USER_DATA_FIELDS.has(targetField) || headers.length !== 1) {
        continue;
      }
      const sourceHeader = headers[0];
      const rawCell = row[sourceHeader] ?? '';
      const maskedOriginal = maskValueForField(rawCell, targetField, sourceHeader);

      const norm = await normalizeAndPrepareUserField(
        targetField,
        rawCell,
        {
          defaultPhoneCountryCode: config.defaultPhoneCountryCode,
          hashExternalId: config.hashExternalId,
          columnMarkedAlreadyHashed: Boolean(config.alreadyHashedColumns[sourceHeader]),
        },
        hashCache
      );

      if (norm.isEmpty) {
        continue;
      }

      if (!norm.valid) {
        diagnostics.push({
          severity: 'error',
          code: norm.errorCode ?? 'INVALID_USER_IDENTIFIER',
          sourceHeader,
          targetField,
          maskedOriginalValue: maskedOriginal,
          message: norm.errorMessage ?? `Invalid ${targetField} value.`,
          recommendation:
            norm.recommendation ?? 'Correct the identifier format or clear the invalid cell.',
        });
        continue;
      }

      if (norm.warningCode && norm.warningMessage) {
        diagnostics.push({
          severity: 'warning',
          code: norm.warningCode,
          sourceHeader,
          targetField,
          maskedOriginalValue: maskedOriginal,
          message: norm.warningMessage,
          recommendation: norm.warningRecommendation ?? '',
        });
      }

      validUserFieldsPresent.add(targetField);

      const normalizedMasked = maskValueForField(norm.normalized, targetField, sourceHeader);
      const outputPreview = norm.wasHashed || norm.wasAlreadyHashed
        ? `${norm.outputValue.slice(0, 10)}…${norm.outputValue.slice(-6)} (sha256)`
        : maskValueForField(norm.outputValue, targetField, sourceHeader);

      fieldTraces.push({
        sourceHeader,
        targetField,
        maskedOriginal,
        normalizedMasked,
        outputPreview,
        wasHashed: norm.wasHashed,
        wasAlreadyHashed: norm.wasAlreadyHashed,
      });

      if (!primaryHashedIdentifierForFingerprint && (targetField === 'em' || targetField === 'ph' || targetField === 'external_id')) {
        primaryHashedIdentifierForFingerprint = norm.outputValue;
      }

      if (ARRAY_WRAPPED_USER_FIELDS.has(targetField)) {
        userData[targetField] = [norm.outputValue];
      } else {
        userData[targetField] = norm.outputValue;
      }
    }

    if (validUserFieldsPresent.size === 0) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_CUSTOMER_MATCH_DATA',
        targetField: 'row',
        message: 'This row has no valid customer matching identifiers in user_data.',
        recommendation: 'Provide at least one valid identifier (such as Email, Phone with country code, External ID, or Meta Lead ID) so Meta can match the offline event.',
      });
    } else {
      const hasStrongIdentifier = Array.from(validUserFieldsPresent).some((f) =>
        STRONG_MATCH_USER_FIELDS.has(f)
      );
      const hasFullNameAndLocation =
        validUserFieldsPresent.has('fn') &&
        validUserFieldsPresent.has('ln') &&
        (validUserFieldsPresent.has('zp') || validUserFieldsPresent.has('ct'));

      if (!hasStrongIdentifier && !hasFullNameAndLocation) {
        diagnostics.push({
          severity: 'warning',
          code: 'LOW_MATCH_QUALITY_USER_DATA',
          targetField: 'row',
          message: 'Weak customer match parameters: row lacks email, phone, external_id, lead_id, or full name + postal/city.',
          recommendation: 'Include hashed email (em) or phone (ph) whenever available to improve Meta Event Match Quality.',
        });
      }
    }

    // 6. Validate custom_data (value, currency, order_id, contents)
    const customData: Record<string, string | number | string[]> = {};
    const isPurchaseEvent = resolvedEventName === 'Purchase';

    const valueHeader = fieldToHeaders.get('value')?.[0];
    const rawValueCell = valueHeader ? (row[valueHeader] ?? '').trim() : '';
    let hasValidValue = false;

    if (rawValueCell) {
      const parsedVal = parseMonetaryValue(rawValueCell);
      if (!parsedVal.valid || parsedVal.numeric === null) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_MONETARY_VALUE',
          sourceHeader: valueHeader,
          targetField: 'value',
          maskedOriginalValue: rawValueCell,
          message: `"${rawValueCell}" is not a valid non-negative monetary value.`,
          recommendation: 'Format purchase amounts as numbers such as 149.99 or 0 (no text or negative signs).',
        });
      } else {
        customData.value = parsedVal.numeric;
        hasValidValue = true;
        fieldTraces.push({
          sourceHeader: valueHeader!,
          targetField: 'value',
          maskedOriginal: rawValueCell,
          normalizedMasked: String(parsedVal.numeric),
          outputPreview: String(parsedVal.numeric),
          wasHashed: false,
          wasAlreadyHashed: false,
        });
        if (parsedVal.warning) {
          diagnostics.push({
            severity: 'warning',
            code: 'VALUE_SYMBOLS_STRIPPED',
            sourceHeader: valueHeader,
            targetField: 'value',
            maskedOriginalValue: rawValueCell,
            normalizedPreview: String(parsedVal.numeric),
            message: parsedVal.warning,
            recommendation: 'Export clean decimal numbers without currency symbols when possible.',
          });
        }
      }
    } else if (isPurchaseEvent) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_PURCHASE_VALUE',
        sourceHeader: valueHeader,
        targetField: 'value',
        message: 'Purchase events require a numeric custom_data.value parameter.',
        recommendation: 'Map and populate the Conversion Value (value) column for all Purchase rows.',
      });
    }

    const currencyHeader = fieldToHeaders.get('currency')?.[0];
    const rawCurrencyCell = currencyHeader ? (row[currencyHeader] ?? '').trim() : '';
    let hasValidCurrency = false;

    if (rawCurrencyCell) {
      const upperCurrency = rawCurrencyCell.toUpperCase();
      if (!ISO_4217_CURRENCIES.has(upperCurrency)) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_CURRENCY_CODE',
          sourceHeader: currencyHeader,
          targetField: 'currency',
          maskedOriginalValue: rawCurrencyCell,
          message: `"${rawCurrencyCell}" is not a valid 3-letter ISO 4217 currency code.`,
          recommendation: 'Use standard 3-letter ISO 4217 currency codes such as USD, EUR, GBP, CAD, or AUD.',
        });
      } else {
        customData.currency = upperCurrency;
        hasValidCurrency = true;
        fieldTraces.push({
          sourceHeader: currencyHeader!,
          targetField: 'currency',
          maskedOriginal: rawCurrencyCell,
          normalizedMasked: upperCurrency,
          outputPreview: upperCurrency,
          wasHashed: false,
          wasAlreadyHashed: false,
        });
      }
    } else if (isPurchaseEvent) {
      diagnostics.push({
        severity: 'error',
        code: 'MISSING_PURCHASE_CURRENCY',
        sourceHeader: currencyHeader,
        targetField: 'currency',
        message: 'Purchase events require a 3-letter ISO 4217 custom_data.currency code.',
        recommendation: 'Map and populate the Currency Code (currency) column (e.g., USD, EUR, GBP).',
      });
    } else if (hasValidValue && !hasValidCurrency) {
      diagnostics.push({
        severity: 'error',
        code: 'VALUE_WITHOUT_CURRENCY',
        sourceHeader: currencyHeader,
        targetField: 'currency',
        message: 'A conversion value was supplied without an ISO 4217 currency code.',
        recommendation: 'Provide a 3-letter currency code (e.g., USD) whenever custom_data.value is present.',
      });
    }

    // Optional custom_data parameters
    const optionalStringCustomFields: MetaFieldKey[] = [
      'order_id',
      'content_name',
      'content_category',
      'content_type',
    ];
    for (const optKey of optionalStringCustomFields) {
      const hdr = fieldToHeaders.get(optKey)?.[0];
      const val = hdr ? (row[hdr] ?? '').trim() : '';
      if (val) {
        customData[optKey] = val;
        const masked = maskValueForField(val, optKey, hdr);
        fieldTraces.push({
          sourceHeader: hdr!,
          targetField: optKey,
          maskedOriginal: masked,
          normalizedMasked: masked,
          outputPreview: masked,
          wasHashed: false,
          wasAlreadyHashed: false,
        });
      }
    }

    const contentIdsHeader = fieldToHeaders.get('content_ids')?.[0];
    const rawContentIds = contentIdsHeader ? (row[contentIdsHeader] ?? '').trim() : '';
    if (rawContentIds) {
      const parts = rawContentIds
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 0) {
        customData.content_ids = parts;
      }
    }

    const numItemsHeader = fieldToHeaders.get('num_items')?.[0];
    const rawNumItems = numItemsHeader ? (row[numItemsHeader] ?? '').trim() : '';
    if (rawNumItems) {
      if (!/^\d+$/.test(rawNumItems) || Number(rawNumItems) < 0) {
        diagnostics.push({
          severity: 'error',
          code: 'INVALID_NUM_ITEMS',
          sourceHeader: numItemsHeader,
          targetField: 'num_items',
          maskedOriginalValue: rawNumItems,
          message: 'Number of items (num_items) must be a whole non-negative integer.',
          recommendation: 'Provide an integer item count such as 1 or 3.',
        });
      } else {
        customData.num_items = Number(rawNumItems);
      }
    }

    // Missing event_id recommendation on Purchase events + composite duplicate check
    if (!rawEventId) {
      if (isPurchaseEvent && !customData.order_id) {
        diagnostics.push({
          severity: 'warning',
          code: 'RECOMMENDED_EVENT_ID_MISSING',
          targetField: 'event_id',
          message: 'No event_id or order_id provided for deduplication.',
          recommendation: 'Map a unique transaction or order ID to event_id so retries never double-count conversions.',
        });
      }

      if (validUnixTime !== null && primaryHashedIdentifierForFingerprint) {
        const fp = `${resolvedEventName}|${validUnixTime}|${primaryHashedIdentifierForFingerprint}|${customData.value ?? ''}|${customData.currency ?? ''}`;
        const prevRows = compositeFingerprintRows.get(fp) ?? [];
        prevRows.push(rowNumber);
        compositeFingerprintRows.set(fp, prevRows);

        if (prevRows.length > 1) {
          isDuplicate = true;
          duplicateGroupRows = prevRows;
          diagnostics.push({
            severity: 'warning',
            code: 'SUSPECTED_DUPLICATE_RECORD_NO_ID',
            targetField: 'row',
            message: `Identical event name, timestamp, customer hash, and amount also appeared in row ${prevRows[0]}.`,
            recommendation: 'Verify whether this row is an accidental duplicate export or map a unique event_id column.',
          });
        }
      }
    }

    const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
    const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

    let status: RowValidationStatus;
    let includedInExport = false;
    let eventObj: MetaServerEvent | undefined;

    if (errorCount > 0) {
      status = 'error';
      includedInExport = false;
    } else if (excludedByDuplicatePolicy) {
      status = 'duplicate_excluded';
      includedInExport = false;
    } else {
      status = warningCount > 0 ? 'warning' : 'valid';
      includedInExport = true;
      eventObj = {
        event_name: resolvedEventName,
        event_time: validUnixTime!,
        action_source: validActionSource!,
        ...(rawEventId ? { event_id: rawEventId } : {}),
        user_data: userData,
        ...(Object.keys(customData).length > 0 ? { custom_data: customData } : {}),
      };
    }

    validatedRows.push({
      rowIndex: idx,
      rowNumber,
      sourceLineNumber,
      status,
      isDuplicate,
      duplicateGroupRows,
      includedInExport,
      eventNameDisplay: resolvedEventName || '—',
      eventTimeDisplay,
      eventTimeUnix: validUnixTime,
      actionSourceDisplay: validActionSource ?? (rawActionSource || '—'),
      maskedEventId,
      errorCount,
      warningCount,
      diagnostics,
      fieldTraces,
      event: eventObj,
    });
  }

  const totalRows = validatedRows.length;
  const validEvents: MetaServerEvent[] = [];
  let cleanValidRows = 0;
  let warningRows = 0;
  let errorRows = 0;
  let duplicateRows = 0;
  let excludedRows = 0;

  for (const r of validatedRows) {
    if (r.isDuplicate) duplicateRows++;
    if (r.status === 'valid') cleanValidRows++;
    if (r.status === 'warning') warningRows++;
    if (r.status === 'error') errorRows++;
    if (!r.includedInExport) {
      excludedRows++;
    } else if (r.event) {
      validEvents.push(r.event);
    }
  }

  const validRows = validEvents.length;
  const validPercentage =
    totalRows > 0 ? Math.round((validRows / totalRows) * 1000) / 10 : 0;

  return {
    generatedAtIso: new Date(referenceNowUnix * 1000).toISOString(),
    specVersion: META_SPEC_REFERENCE.apiVersionReviewed,
    datasetId: dataset.id,
    fileName: dataset.fileName,
    summary: {
      totalRows,
      validRows,
      cleanValidRows,
      warningRows,
      errorRows,
      duplicateRows,
      excludedRows,
      validPercentage,
      exportReady: validRows > 0 && mappingSummary.canRunValidation,
    },
    structuralIssues: dataset.structuralIssues,
    mappingSummary,
    rows: validatedRows,
    payload: {
      data: validEvents,
    },
  };
}
