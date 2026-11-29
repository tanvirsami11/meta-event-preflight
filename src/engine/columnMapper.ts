import { ALL_USER_DATA_FIELDS, type MetaFieldKey } from './metaSpec';
import { maskValueForField } from './redaction';
import type {
  MappingSuggestion,
  MappingValidationSummary,
  ParsedDataset,
  PreflightConfig,
} from './types';

interface HeaderRule {
  field: MetaFieldKey;
  exactPhrases: string[];
  tokenPatterns: string[][];
}

/**
 * Token-boundary-aware header mapping dictionary.
 * Normalized headers are padded as `_${tokens.join('_')}_` and matched ONLY on full `_` boundaries,
 * never via unsafe raw `.includes()` substring checks.
 */
const HEADER_RULES: ReadonlyArray<HeaderRule> = [
  {
    field: 'event_name',
    exactPhrases: ['event_name', 'event', 'meta_event', 'conversion_event', 'event_type'],
    tokenPatterns: [['event', 'name'], ['conversion', 'type'], ['stage', 'event']],
  },
  {
    field: 'event_time',
    exactPhrases: [
      'event_time',
      'event_timestamp',
      'conversion_time',
      'conversion_date',
      'purchase_date',
      'order_date',
      'sale_date',
      'transaction_date',
      'occurred_at',
      'closed_at',
    ],
    tokenPatterns: [
      ['event', 'time'],
      ['event', 'date'],
      ['order', 'date'],
      ['purchase', 'date'],
      ['sale', 'time'],
      ['conversion', 'timestamp'],
      ['created', 'at'],
      ['timestamp'],
    ],
  },
  {
    field: 'action_source',
    exactPhrases: ['action_source', 'event_source', 'conversion_source'],
    tokenPatterns: [['action', 'source'], ['conversion', 'channel'], ['sales', 'channel']],
  },
  {
    field: 'event_id',
    exactPhrases: ['event_id', 'dedup_id', 'deduplication_id'],
    tokenPatterns: [['event', 'id'], ['dedup', 'id'], ['deduplication', 'id']],
  },
  {
    field: 'em',
    exactPhrases: [
      'em',
      'email',
      'email_address',
      'customer_email',
      'contact_email',
      'buyer_email',
      'user_email',
      'e_mail',
    ],
    tokenPatterns: [['email'], ['e', 'mail']],
  },
  {
    field: 'ph',
    exactPhrases: [
      'ph',
      'phone',
      'phone_number',
      'customer_phone',
      'mobile',
      'mobile_phone',
      'telephone',
      'cell_phone',
    ],
    tokenPatterns: [['phone'], ['mobile'], ['telephone'], ['tel']],
  },
  {
    field: 'fn',
    exactPhrases: ['fn', 'first_name', 'firstname', 'given_name', 'customer_first_name', 'fname'],
    tokenPatterns: [['first', 'name'], ['given', 'name'], ['fname']],
  },
  {
    field: 'ln',
    exactPhrases: ['ln', 'last_name', 'lastname', 'surname', 'family_name', 'customer_last_name', 'lname'],
    tokenPatterns: [['last', 'name'], ['family', 'name'], ['surname'], ['lname']],
  },
  {
    field: 'ge',
    exactPhrases: ['ge', 'gender', 'sex'],
    tokenPatterns: [['gender']],
  },
  {
    field: 'db',
    exactPhrases: ['db', 'dob', 'date_of_birth', 'birth_date', 'birthdate'],
    tokenPatterns: [['date', 'of', 'birth'], ['birth', 'date'], ['dob']],
  },
  {
    field: 'ct',
    exactPhrases: ['ct', 'city', 'billing_city', 'customer_city', 'town'],
    tokenPatterns: [['city'], ['town']],
  },
  {
    field: 'st',
    exactPhrases: ['st', 'state', 'province', 'billing_state', 'state_code', 'region_code'],
    tokenPatterns: [['state'], ['province']],
  },
  {
    field: 'zp',
    exactPhrases: ['zp', 'zip', 'zip_code', 'zipcode', 'postal_code', 'postcode', 'billing_zip'],
    tokenPatterns: [['zip'], ['postal', 'code'], ['postcode']],
  },
  {
    field: 'country',
    exactPhrases: ['country', 'country_code', 'billing_country', 'customer_country', 'iso_country'],
    tokenPatterns: [['country']],
  },
  {
    field: 'external_id',
    exactPhrases: ['external_id', 'crm_id', 'customer_id', 'contact_id', 'member_id', 'loyalty_id'],
    tokenPatterns: [
      ['external', 'id'],
      ['crm', 'id'],
      ['customer', 'id'],
      ['contact', 'id'],
      ['loyalty', 'id'],
    ],
  },
  {
    field: 'lead_id',
    exactPhrases: ['lead_id', 'meta_lead_id', 'fb_lead_id'],
    tokenPatterns: [['lead', 'id']],
  },
  {
    field: 'fbc',
    exactPhrases: ['fbc', 'fb_click_id'],
    tokenPatterns: [['fbc']],
  },
  {
    field: 'fbp',
    exactPhrases: ['fbp', 'fb_browser_id'],
    tokenPatterns: [['fbp']],
  },
  {
    field: 'client_ip_address',
    exactPhrases: ['client_ip_address', 'ip_address', 'client_ip', 'user_ip'],
    tokenPatterns: [['ip', 'address'], ['client', 'ip']],
  },
  {
    field: 'client_user_agent',
    exactPhrases: ['client_user_agent', 'user_agent'],
    tokenPatterns: [['user', 'agent']],
  },
  {
    field: 'subscription_id',
    exactPhrases: ['subscription_id'],
    tokenPatterns: [['subscription', 'id']],
  },
  {
    field: 'fb_login_id',
    exactPhrases: ['fb_login_id', 'facebook_login_id'],
    tokenPatterns: [['fb', 'login', 'id'], ['facebook', 'login', 'id']],
  },
  {
    field: 'madid',
    exactPhrases: ['madid', 'mobile_advertiser_id', 'idfa', 'aaid'],
    tokenPatterns: [['madid'], ['idfa'], ['aaid']],
  },
  {
    field: 'value',
    exactPhrases: [
      'value',
      'event_value',
      'conversion_value',
      'order_value',
      'order_total',
      'sale_amount',
      'purchase_amount',
      'total_amount',
      'amount',
      'revenue',
    ],
    tokenPatterns: [
      ['order', 'total'],
      ['order', 'value'],
      ['purchase', 'value'],
      ['sale', 'amount'],
      ['conversion', 'value'],
      ['revenue'],
      ['amount'],
    ],
  },
  {
    field: 'currency',
    exactPhrases: ['currency', 'currency_code', 'iso_currency', 'order_currency'],
    tokenPatterns: [['currency']],
  },
  {
    field: 'order_id',
    exactPhrases: ['order_id', 'transaction_id', 'invoice_id', 'receipt_id', 'pos_order_id'],
    tokenPatterns: [['order', 'id'], ['transaction', 'id'], ['invoice', 'id'], ['receipt', 'id']],
  },
  {
    field: 'content_name',
    exactPhrases: ['content_name', 'product_name', 'item_name'],
    tokenPatterns: [['content', 'name'], ['product', 'name'], ['item', 'name']],
  },
  {
    field: 'content_category',
    exactPhrases: ['content_category', 'product_category', 'item_category'],
    tokenPatterns: [['content', 'category'], ['product', 'category']],
  },
  {
    field: 'content_ids',
    exactPhrases: ['content_ids', 'sku', 'product_sku', 'product_id', 'item_sku'],
    tokenPatterns: [['content', 'ids'], ['sku']],
  },
  {
    field: 'content_type',
    exactPhrases: ['content_type'],
    tokenPatterns: [['content', 'type']],
  },
  {
    field: 'num_items',
    exactPhrases: ['num_items', 'quantity', 'item_count'],
    tokenPatterns: [['num', 'items'], ['quantity'], ['item', 'count']],
  },
];

export function tokenizeHeader(header: string): {
  phrase: string;
  paddedTokens: string;
  tokens: string[];
} {
  // Strip duplicate disambiguation suffix like " (2)" before tokenizing, or detect if duplicated
  const withoutDupSuffix = header
    .trim()
    .replace(/\s*\(\d+\)$/, '');

  // Split camelCase (`firstName` -> `first_Name`) and non-alphanumerics into `_` tokens
  const snake = withoutDupSuffix
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const tokens = snake ? snake.split('_').filter(Boolean) : [];
  return {
    phrase: snake,
    paddedTokens: tokens.length > 0 ? `_${tokens.join('_')}_` : '',
    tokens,
  };
}

function containsAllTokenBoundaries(paddedTokens: string, patternTokens: string[]): boolean {
  if (!paddedTokens || patternTokens.length === 0) return false;
  // Match contiguous sequence `_tok1_tok2_` OR every individual `_tok_` token boundary
  const contiguous = `_${patternTokens.join('_')}_`;
  if (paddedTokens.includes(contiguous)) {
    return true;
  }
  return patternTokens.every((tok) => paddedTokens.includes(`_${tok}_`));
}

export function suggestColumnMappings(dataset: ParsedDataset): MappingSuggestion[] {
  return dataset.headers.map((sourceHeader, idx) => {
    const rawHeader = dataset.rawHeaders[idx] ?? sourceHeader;
    const isDuplicateRenamed = /\s\(\d+\)$/.test(sourceHeader) && sourceHeader !== rawHeader;
    const isEmptyGenerated = sourceHeader.startsWith('__empty_column_');

    const sampleRawValues: string[] = [];
    for (const row of dataset.rows) {
      const cell = (row[sourceHeader] ?? '').trim();
      if (cell && sampleRawValues.length < 3) {
        sampleRawValues.push(cell);
      }
      if (sampleRawValues.length >= 3) break;
    }

    if (isEmptyGenerated) {
      return {
        sourceHeader,
        rawHeader: '(Empty Header)',
        suggestedField: null,
        candidateFields: [],
        confidence: 'unmapped',
        reason: 'Empty column header in source file — left unmapped.',
        requiresConfirmation: false,
        sampleValuesMasked: sampleRawValues.map((v) => maskValueForField(v, null, sourceHeader)),
      };
    }

    const { phrase, paddedTokens } = tokenizeHeader(rawHeader);

    // 1. Check exact normalized header match
    const exactMatches: MetaFieldKey[] = [];
    for (const rule of HEADER_RULES) {
      if (rule.exactPhrases.includes(phrase)) {
        exactMatches.push(rule.field);
      }
    }

    if (exactMatches.length === 1 && !isDuplicateRenamed) {
      const target = exactMatches[0];
      return {
        sourceHeader,
        rawHeader,
        suggestedField: target,
        candidateFields: exactMatches,
        confidence: 'exact',
        reason: `Exact header match for ${target}.`,
        requiresConfirmation: false,
        sampleValuesMasked: sampleRawValues.map((v) => maskValueForField(v, target, rawHeader)),
      };
    }

    // 2. Check whole-token boundary patterns (`_${token}_`)
    const tokenMatches: MetaFieldKey[] = [];
    for (const rule of HEADER_RULES) {
      if (rule.tokenPatterns.some((pat) => containsAllTokenBoundaries(paddedTokens, pat))) {
        if (!tokenMatches.includes(rule.field)) {
          tokenMatches.push(rule.field);
        }
      }
    }

    // Guard against currency / value cross-matches (e.g. `order_currency_value` or `lead_order_id`)
    if (isDuplicateRenamed && (exactMatches.length > 0 || tokenMatches.length > 0)) {
      const candidates = exactMatches.length > 0 ? exactMatches : tokenMatches;
      return {
        sourceHeader,
        rawHeader,
        suggestedField: candidates[0] ?? null,
        candidateFields: candidates,
        confidence: 'ambiguous',
        reason: `Duplicate header "${rawHeader}" appeared multiple times in file — confirm which column should map to ${candidates[0]}.`,
        requiresConfirmation: true,
        sampleValuesMasked: sampleRawValues.map((v) =>
          maskValueForField(v, candidates[0] ?? null, rawHeader)
        ),
      };
    }

    if (tokenMatches.length > 1) {
      return {
        sourceHeader,
        rawHeader,
        suggestedField: tokenMatches[0],
        candidateFields: tokenMatches,
        confidence: 'ambiguous',
        reason: `Multiple Meta fields match header tokens (${tokenMatches.join(', ')}) — explicit confirmation required.`,
        requiresConfirmation: true,
        sampleValuesMasked: sampleRawValues.map((v) =>
          maskValueForField(v, tokenMatches[0], rawHeader)
        ),
      };
    }

    if (tokenMatches.length === 1) {
      const target = tokenMatches[0];
      return {
        sourceHeader,
        rawHeader,
        suggestedField: target,
        candidateFields: [target],
        confidence: 'token',
        reason: `Matched header token boundary for ${target} — confirm or adjust before export.`,
        requiresConfirmation: true,
        sampleValuesMasked: sampleRawValues.map((v) => maskValueForField(v, target, rawHeader)),
      };
    }

    return {
      sourceHeader,
      rawHeader,
      suggestedField: null,
      candidateFields: [],
      confidence: 'unmapped',
      reason: 'No direct Meta CAPI field match — column will be omitted from JSON export unless mapped.',
      requiresConfirmation: false,
      sampleValuesMasked: sampleRawValues.map((v) => maskValueForField(v, null, rawHeader)),
    };
  });
}

export function createInitialPreflightConfig(
  dataset: ParsedDataset,
  suggestions: MappingSuggestion[]
): PreflightConfig {
  const columnMappings: Record<string, MetaFieldKey | ''> = {};
  const confirmedUncertainHeaders: Record<string, boolean> = {};
  const usedTargets = new Set<MetaFieldKey>();

  // First pass: assign exact non-conflicting matches automatically
  for (const s of suggestions) {
    if (s.confidence === 'exact' && s.suggestedField && !usedTargets.has(s.suggestedField)) {
      columnMappings[s.sourceHeader] = s.suggestedField;
      usedTargets.add(s.suggestedField);
    } else {
      columnMappings[s.sourceHeader] = '';
    }
  }

  const hasEventNameCol = Object.values(columnMappings).includes('event_name');
  const hasActionSourceCol = Object.values(columnMappings).includes('action_source');

  return {
    columnMappings,
    confirmedUncertainHeaders,
    actionSourceMode: hasActionSourceCol ? 'column' : 'fixed',
    fixedActionSource: hasActionSourceCol ? '' : dataset.isSampleDataset ? 'physical_store' : '',
    eventNameMode: hasEventNameCol ? 'column' : 'fixed',
    fixedEventName: hasEventNameCol ? '' : 'Purchase',
    dateFormatPreference: 'auto',
    timezone: dataset.isSampleDataset ? 'America/New_York' : '',
    defaultPhoneCountryCode: '',
    hashExternalId: true,
    alreadyHashedColumns: {},
    duplicatePolicy: 'exclude_subsequent',
  };
}

export function evaluateMappingConfiguration(
  dataset: ParsedDataset,
  suggestions: MappingSuggestion[],
  config: PreflightConfig
): MappingValidationSummary {
  const missingRequired: string[] = [];
  const targetToHeaders = new Map<MetaFieldKey, string[]>();
  const unmappedHeaders: string[] = [];
  const unconfirmedSuggestions: string[] = [];

  const suggestionByHeader = new Map(suggestions.map((s) => [s.sourceHeader, s]));

  for (const header of dataset.headers) {
    const target = config.columnMappings[header] ?? '';
    const suggestion = suggestionByHeader.get(header);

    if (!target) {
      unmappedHeaders.push(header);
      if (
        suggestion &&
        suggestion.requiresConfirmation &&
        suggestion.suggestedField &&
        !config.confirmedUncertainHeaders[header]
      ) {
        unconfirmedSuggestions.push(header);
      }
      continue;
    }

    const list = targetToHeaders.get(target) ?? [];
    list.push(header);
    targetToHeaders.set(target, list);
  }

  const duplicateDestinations: Array<{ field: MetaFieldKey; headers: string[] }> = [];
  for (const [field, headers] of targetToHeaders.entries()) {
    if (headers.length > 1) {
      duplicateDestinations.push({ field, headers });
    }
  }

  // Check required core event configuration
  const hasEventTimeMapped = (targetToHeaders.get('event_time')?.length ?? 0) > 0;
  if (!hasEventTimeMapped) {
    missingRequired.push('Map an Event Date / Time (event_time) column.');
  }

  if (config.eventNameMode === 'column') {
    if ((targetToHeaders.get('event_name')?.length ?? 0) === 0) {
      missingRequired.push(
        'Map an Event Name (event_name) column or switch Event Name Mode to a fixed event.'
      );
    }
  } else if (!config.fixedEventName.trim()) {
    missingRequired.push('Enter or select a fixed Event Name (such as Purchase or Lead).');
  }

  if (config.actionSourceMode === 'column') {
    if ((targetToHeaders.get('action_source')?.length ?? 0) === 0) {
      missingRequired.push(
        'Map an Action Source (action_source) column or select a fixed non-web Action Source.'
      );
    }
  } else if (!config.fixedActionSource) {
    missingRequired.push(
      'Select an Action Source (for example, physical_store or phone_call). Meta Event Preflight never silently assumes website.'
    );
  }

  const mappedUserDataCount = Array.from(targetToHeaders.keys()).filter((k) =>
    ALL_USER_DATA_FIELDS.has(k)
  ).length;

  if (mappedUserDataCount === 0) {
    missingRequired.push(
      'Map at least one Customer Identifier column (such as Email, Phone, External ID, or Lead ID) for user_data matching.'
    );
  }

  const canRunValidation =
    missingRequired.length === 0 && duplicateDestinations.length === 0;

  return {
    missingRequired,
    duplicateDestinations,
    unconfirmedSuggestions,
    unmappedHeaders,
    canRunValidation,
  };
}
