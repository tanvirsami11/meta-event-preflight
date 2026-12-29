// Meta Event Preflight — agent endpoint core (stateless, no storage).
// Issue: AI agents preparing Meta offline-conversion uploads had no way to
// validate a CSV before sending it to Meta; the web tool needs a human.
// Use case: an ads/CRM agent calls validate_meta_events_csv (MCP) or
// POST /api/validate with CSV text and gets masked, row-level diagnostics.
// What changed: new shared validation core for the MCP + REST endpoints.
// Privacy: input is processed in memory only, never stored or logged, and
// diagnostics never echo identifier values (emails, phones, event ids).

export const LIMITS = {
  maxCsvBytes: 100_000,
  maxRows: 500,
  maxDiagnostics: 100,
};

export const NON_WEB_ACTION_SOURCES = [
  'physical_store',
  'phone_call',
  'chat',
  'email',
  'system_generated',
  'business_messaging',
  'app',
  'other',
];

export const STANDARD_EVENTS = [
  'Purchase', 'Lead', 'CompleteRegistration', 'Schedule', 'Contact',
  'SubmitApplication', 'Subscribe', 'StartTrial', 'FindLocation',
  'AddPaymentInfo', 'InitiateCheckout', 'AddToCart', 'CustomizeProduct',
  'Donate',
];

// Header aliases -> Meta field. Token-normalised (lowercase, non-alnum -> _).
const ALIASES = {
  event_name: ['event_name', 'event', 'conversion_event', 'event_type'],
  event_time: ['event_time', 'event_date', 'timestamp', 'conversion_time', 'date', 'datetime', 'time', 'occurred_at', 'created_at'],
  action_source: ['action_source', 'source', 'channel'],
  event_id: ['event_id', 'transaction_id', 'conversion_id', 'dedup_id'],
  em: ['em', 'email', 'email_address', 'customer_email', 'user_email'],
  ph: ['ph', 'phone', 'phone_number', 'customer_phone', 'mobile', 'telephone'],
  external_id: ['external_id', 'customer_id', 'user_id', 'crm_id', 'contact_id'],
  lead_id: ['lead_id', 'meta_lead_id'],
  fn: ['fn', 'first_name', 'firstname'],
  ln: ['ln', 'last_name', 'lastname', 'surname'],
  value: ['value', 'amount', 'revenue', 'purchase_value', 'total', 'price'],
  currency: ['currency', 'currency_code'],
  order_id: ['order_id', 'order_number'],
};

const KNOWN_FIELDS = new Set(Object.keys(ALIASES));

function normaliseHeader(header) {
  return String(header).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

// Minimal RFC-4180-style parser: quoted fields, escaped quotes, CRLF, TSV.
export function parseDelimited(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/\t/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? '\t' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
      } else { field += ch; }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field); field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else { field += ch; }
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function suggestMappings(headers) {
  const mapping = {};
  const used = new Set();
  for (const header of headers) {
    const norm = normaliseHeader(header);
    for (const [field, aliases] of Object.entries(ALIASES)) {
      if (!used.has(field) && aliases.includes(norm)) {
        mapping[header] = field;
        used.add(field);
        break;
      }
    }
  }
  return mapping;
}

// Offset (ms) of an IANA timezone at a given UTC instant, via Intl.
function tzOffsetMs(timeZone, utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

// Parse an event timestamp to unix seconds. Returns {unix} or {error}.
export function parseEventTime(raw, timeZone) {
  const value = String(raw ?? '').trim();
  if (!value) return { error: 'missing' };
  if (/^\d{10}$/.test(value)) return { unix: Number(value) };
  if (/^\d{13}$/.test(value)) return { unix: Math.floor(Number(value) / 1000) };
  const iso = value.replace(' ', 'T');
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) {
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? { error: 'unparseable' } : { unix: Math.floor(ms / 1000) };
  }
  const naive = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (naive) {
    if (!timeZone) return { error: 'timezone_required' };
    try {
      const guessUtc = Date.UTC(+naive[1], +naive[2] - 1, +naive[3], +naive[4], +naive[5], +(naive[6] ?? 0));
      const offset = tzOffsetMs(timeZone, guessUtc);
      return { unix: Math.floor((guessUtc - offset) / 1000) };
    } catch {
      return { error: 'invalid_timezone' };
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { error: 'date_only' };
  return { error: 'unparseable' };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HASH_RE = /^[a-f0-9]{64}$/i;

export function validateCsv(input = {}) {
  const csv = typeof input.csv_text === 'string' ? input.csv_text : '';
  const diagnostics = [];
  const add = (severity, code, message, fix, row, field) => {
    if (diagnostics.length < LIMITS.maxDiagnostics) {
      diagnostics.push({ severity, code, ...(row ? { row } : {}), ...(field ? { field } : {}), message, fix });
    }
  };

  if (!csv.trim()) {
    return { ok: false, error: { code: 'EMPTY_CSV', message: 'csv_text is empty. Send CSV or TSV text with a header row and at least one data row.' } };
  }
  if (new TextEncoder().encode(csv).length > LIMITS.maxCsvBytes) {
    return { ok: false, error: { code: 'CSV_TOO_LARGE', message: `Free agent endpoint limit is ${LIMITS.maxCsvBytes} bytes / ${LIMITS.maxRows} rows per call. Split the file or use the web tool at https://meta.danubeledger.com for larger files.` } };
  }

  const matrix = parseDelimited(csv.replace(/^\uFEFF/, ''));
  if (matrix.length < 2) {
    return { ok: false, error: { code: 'NO_DATA_ROWS', message: 'CSV needs a header row plus at least one data row.' } };
  }
  const headers = matrix[0].map((h) => h.trim());
  const dataRows = matrix.slice(1);
  if (dataRows.length > LIMITS.maxRows) {
    return { ok: false, error: { code: 'TOO_MANY_ROWS', message: `Free agent endpoint limit is ${LIMITS.maxRows} rows per call (got ${dataRows.length}). Split the file or use the web tool.` } };
  }

  // Column mapping: explicit override wins, otherwise alias suggestion.
  const mapping = suggestMappings(headers);
  if (input.column_mappings && typeof input.column_mappings === 'object') {
    for (const [header, field] of Object.entries(input.column_mappings)) {
      if (!headers.includes(header)) {
        add('error', 'UNKNOWN_HEADER', `column_mappings names a header that is not in the CSV: "${header}".`, 'Use exact header names from row 1.', null, null);
      } else if (field === '' || field === null) {
        delete mapping[header];
      } else if (!KNOWN_FIELDS.has(field)) {
        add('error', 'UNKNOWN_FIELD', `Unknown Meta field "${field}" for header "${header}".`, `Use one of: ${[...KNOWN_FIELDS].join(', ')}.`, null, null);
      } else {
        mapping[header] = field;
      }
    }
  }
  const headerFor = {};
  for (const [header, field] of Object.entries(mapping)) {
    if (headerFor[field]) {
      add('error', 'DUPLICATE_FIELD_MAPPING', `Field ${field} is mapped from two columns ("${headerFor[field]}" and "${header}").`, 'Map each Meta field from at most one column.', null, field);
    } else {
      headerFor[field] = header;
    }
  }

  const fixedEventName = String(input.fixed_event_name ?? '').trim();
  const fixedActionSource = String(input.fixed_action_source ?? '').trim();
  if (!headerFor.event_time) add('error', 'MISSING_EVENT_TIME', 'No event_time column found.', 'Add an event_time column (unix seconds or ISO 8601), or map one via column_mappings.', null, 'event_time');
  if (!headerFor.event_name && !fixedEventName) add('error', 'MISSING_EVENT_NAME', 'No event_name column and no fixed_event_name given.', 'Add an event_name column (e.g. Purchase, Lead) or pass fixed_event_name.', null, 'event_name');
  if (!headerFor.action_source && !fixedActionSource) add('error', 'MISSING_ACTION_SOURCE', 'No action_source column and no fixed_action_source given. This tool never assumes "website".', `Pass fixed_action_source, one of: ${NON_WEB_ACTION_SOURCES.join(', ')}.`, null, 'action_source');
  if (fixedActionSource && !NON_WEB_ACTION_SOURCES.includes(fixedActionSource)) {
    add('error', 'ACTION_SOURCE_UNSUPPORTED', `fixed_action_source "${fixedActionSource}" is not a supported non-web source.`, `Use one of: ${NON_WEB_ACTION_SOURCES.join(', ')}.`, null, 'action_source');
  }
  const identifierFields = ['em', 'ph', 'external_id', 'lead_id'].filter((f) => headerFor[f]);
  if (identifierFields.length === 0) {
    add('error', 'MISSING_IDENTIFIER', 'No customer identifier column found (email, phone, external_id or lead_id). Meta cannot match these events.', 'Add at least one identifier column; email + phone together match best.', null, null);
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  const cell = (row, field) => {
    const header = headerFor[field];
    if (!header) return '';
    return String(row[headers.indexOf(header)] ?? '').trim();
  };
  const eventIdRows = new Map();
  let errorRows = 0;
  let warningRows = 0;

  dataRows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    let rowError = false;
    let rowWarning = false;
    const err = (code, message, fix, field) => { rowError = true; add('error', code, message, fix, rowNumber, field); };
    const warn = (code, message, fix, field) => { rowWarning = true; add('warning', code, message, fix, rowNumber, field); };

    if (row.length !== headers.length) {
      err('INCONSISTENT_COLUMN_COUNT', `Row has ${row.length} columns, expected ${headers.length}.`, 'Check for unquoted commas or extra delimiters.', null);
    }

    const eventName = cell(row, 'event_name') || fixedEventName;
    if (eventName && !STANDARD_EVENTS.includes(eventName)) {
      warn('CUSTOM_EVENT_NAME', `Event name "${eventName}" is not a Meta standard event.`, 'Custom events are allowed, but check spelling/casing if you meant a standard event (e.g. Purchase).', 'event_name');
    }

    const actionSource = cell(row, 'action_source') || fixedActionSource;
    if (actionSource && !NON_WEB_ACTION_SOURCES.includes(actionSource)) {
      err('ACTION_SOURCE_UNSUPPORTED', `action_source "${actionSource}" is not supported by this offline preflight.`, `Use one of: ${NON_WEB_ACTION_SOURCES.join(', ')}.`, 'action_source');
    }

    if (headerFor.event_time) {
      const parsed = parseEventTime(cell(row, 'event_time'), input.timezone);
      if (parsed.error === 'missing') err('MISSING_EVENT_TIME_VALUE', 'event_time is empty.', 'Every event needs a timestamp.', 'event_time');
      else if (parsed.error === 'timezone_required') err('TIMEZONE_REQUIRED', 'event_time has no timezone offset and no timezone was given. The timezone is never guessed.', 'Use unix seconds, ISO 8601 with offset (e.g. 2026-12-29T14:30:00+01:00), or pass timezone (IANA name).', 'event_time');
      else if (parsed.error === 'invalid_timezone') err('INVALID_TIMEZONE', `timezone "${input.timezone}" is not a valid IANA timezone.`, 'Pass e.g. Europe/Budapest or America/New_York.', 'event_time');
      else if (parsed.error === 'date_only') err('DATE_ONLY_TIMESTAMP', 'event_time is a date with no time of day.', 'Add the time of day and timezone, or use unix seconds.', 'event_time');
      else if (parsed.error) err('UNPARSEABLE_TIMESTAMP', 'event_time could not be parsed.', 'Use unix seconds/milliseconds or ISO 8601.', 'event_time');
      else if (parsed.unix > nowUnix + 300) err('FUTURE_EVENT_TIME', 'event_time is in the future. Meta rejects future-dated events.', 'Check the clock/timezone of the source system.', 'event_time');
      else if (parsed.unix < nowUnix - 7 * 24 * 3600) err('EVENT_TOO_OLD', 'event_time is more than 7 days old. One stale event can make Meta reject the whole /events batch.', 'Upload offline events within 7 days, ideally daily; exclude older rows.', 'event_time');
    }

    const email = cell(row, 'em');
    if (email && !HASH_RE.test(email) && !EMAIL_RE.test(email)) {
      err('INVALID_EMAIL', 'Email value is not a valid email address (value masked).', 'Fix or remove the row; Meta hashes emails after normalisation, so send the plain address.', 'em');
    }
    const phone = cell(row, 'ph');
    if (phone && !HASH_RE.test(phone)) {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        err('INVALID_PHONE', 'Phone value does not look like a phone number (value masked).', 'Send digits with country code, e.g. +14155550123.', 'ph');
      } else if (!phone.startsWith('+') && !String(input.default_phone_country_code ?? '').trim()) {
        warn('PHONE_COUNTRY_CODE_MISSING', 'Phone has no + country code and no default_phone_country_code was given (value masked).', 'Add the country code or pass default_phone_country_code (digits only, e.g. "1" or "36").', 'ph');
      }
    }
    if (!email && !phone && !cell(row, 'external_id') && !cell(row, 'lead_id')) {
      err('ROW_WITHOUT_IDENTIFIER', 'Row has no email, phone, external_id or lead_id. Meta cannot match it.', 'Add an identifier or exclude the row.', null);
    }

    const value = cell(row, 'value');
    const currency = cell(row, 'currency');
    if (value) {
      const numeric = Number(value.replace(/^[$€£¥]\s*/, '').replace(/,/g, ''));
      if (!Number.isFinite(numeric) || numeric < 0) {
        err('INVALID_VALUE', 'value is not a non-negative number.', 'Send a plain number, e.g. 49.99.', 'value');
      }
      if (!currency) err('VALUE_WITHOUT_CURRENCY', 'value is set but currency is empty.', 'Add an ISO 4217 currency code, e.g. USD or EUR.', 'currency');
    }
    if (currency && !/^[A-Za-z]{3}$/.test(currency)) {
      err('INVALID_CURRENCY', `currency "${currency}" is not a 3-letter ISO code.`, 'Use e.g. USD, EUR, HUF.', 'currency');
    }

    const eventId = cell(row, 'event_id');
    if (eventId) {
      const list = eventIdRows.get(eventId) ?? [];
      list.push(rowNumber);
      eventIdRows.set(eventId, list);
    }

    if (rowError) errorRows += 1;
    else if (rowWarning) warningRows += 1;
  });

  for (const rows of eventIdRows.values()) {
    if (rows.length > 1) {
      add('warning', 'DUPLICATE_EVENT_ID', `event_id repeats on rows ${rows.join(', ')} (value masked). Meta deduplicates on event_name + event_id.`, 'Keep one row per event_id, or confirm the duplicates are the same event sent twice on purpose.', null, 'event_id');
    }
  }

  const structuralErrors = diagnostics.filter((d) => d.severity === 'error' && !d.row).length;
  const totalRows = dataRows.length;
  return {
    ok: true,
    export_ready: errorRows === 0 && structuralErrors === 0,
    summary: {
      total_rows: totalRows,
      clean_rows: totalRows - errorRows - warningRows,
      warning_rows: warningRows,
      error_rows: errorRows,
      structural_errors: structuralErrors,
    },
    column_mapping_used: mapping,
    unmapped_headers: headers.filter((h) => !mapping[h]),
    diagnostics,
    diagnostics_truncated: diagnostics.length >= LIMITS.maxDiagnostics,
    privacy: 'Processed in memory only. Input was not stored or logged, and identifier values are masked in diagnostics.',
    next_step: errorRows === 0 && structuralErrors === 0
      ? 'No blocking errors. Build the Meta payload with the web tool at https://meta.danubeledger.com (runs locally in the browser) or your own CAPI sender.'
      : 'Fix the error diagnostics and re-run validation before uploading to Meta.',
  };
}

export function requirements() {
  return {
    tool: 'Meta Event Preflight',
    purpose: 'Validate CRM/POS offline-conversion CSVs before sending them to Meta Conversions API.',
    required_per_event: [
      'event_name (standard event like Purchase/Lead, or a custom name)',
      'event_time (unix seconds, or ISO 8601; naive datetimes need an explicit timezone — never guessed)',
      `action_source (non-web: ${NON_WEB_ACTION_SOURCES.join(', ')}; never assumed to be website)`,
      'at least one customer identifier: email, phone, external_id or lead_id (email + phone match best)',
    ],
    freshness_rule: 'Events older than 7 days can make Meta reject the whole /events batch. Upload within 7 days, ideally daily.',
    value_rule: 'value must be a non-negative number and always needs a 3-letter ISO currency code.',
    deduplication: 'event_id + event_name deduplicate browser/server copies of the same event.',
    free_agent_limits: `${LIMITS.maxRows} rows / ${LIMITS.maxCsvBytes} bytes per call. Larger files: web tool at https://meta.danubeledger.com (browser-local, nothing uploaded).`,
    privacy: 'Agent endpoint processes input in memory only; nothing is stored or logged; identifier values are masked in diagnostics. If your policy forbids sending customer data to a third party, use the browser-local web tool instead.',
  };
}
