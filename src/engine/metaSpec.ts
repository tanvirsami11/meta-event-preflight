/**
 * Centralized Meta Conversions API Specification & Rule Reference
 *
 * Official Documentation Reviewed:
 * - Overview: https://developers.facebook.com/docs/marketing-api/conversions-api/
 * - Offline Events CAPI Guide: https://developers.facebook.com/documentation/ads-commerce/conversions-api/offline-events
 * - Parameters (v25.0): https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/
 * - Customer Information Parameters: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/
 *
 * Review Context:
 * - Reviewed Date: 2026-11-29
 * - Schema Target: Current Meta Conversions API Server-Event (`{"data": [...]}`)
 * - Deprecated Endpoints Excluded: Dedicated Offline Conversions API (`/{offline_conversion_data_set_id}/events`) and `match_keys` are NOT used.
 * - Timestamp Freshness vs. Physical-Store Timing Guidance:
 *   Meta's Conversions API and Offline Events documentation state that `/events` requests containing any `event_time`
 *   more than 7 days in the past are rejected in full. Separately, Meta's offline/physical-store documentation discusses
 *   a 62-day window for `physical_store` upload/attribution timing context (while some parameter notes mention 62 days
 *   specifically under `physical_store`). Because any >7-day event in a standard `/events` payload risks rejecting the
 *   entire batch, >7-day timestamps are treated as blocking errors across all action sources, and 62-day timing context
 *   is surfaced strictly as explanatory guidance when `action_source === "physical_store"`.
 */

export const META_SPEC_REFERENCE = {
  apiVersionReviewed: 'v25.0',
  reviewedDate: '2026-11-29',
  primaryDocsUrl: 'https://developers.facebook.com/docs/marketing-api/conversions-api/',
  offlineEventsDocsUrl:
    'https://developers.facebook.com/documentation/ads-commerce/conversions-api/offline-events',
  parametersDocsUrl:
    'https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/',
  maxFileSizeBytes: 15 * 1024 * 1024, // 15 MB browser memory-safe cap
  maxRowsAllowed: 50_000,
  workerThresholdRows: 500,
  standardFreshnessWindowDays: 7,
  physicalStoreGuidanceWindowDays: 62,
} as const;

export const NON_WEB_ACTION_SOURCES = [
  'physical_store',
  'phone_call',
  'chat',
  'email',
  'system_generated',
  'business_messaging',
  'app',
  'other',
] as const;

export type NonWebActionSource = (typeof NON_WEB_ACTION_SOURCES)[number];

export const ALL_DOCUMENTED_ACTION_SOURCES = [
  ...NON_WEB_ACTION_SOURCES,
  'website',
] as const;

export type DocumentedActionSource = (typeof ALL_DOCUMENTED_ACTION_SOURCES)[number];

export const ACTION_SOURCE_OPTIONS: ReadonlyArray<{
  value: NonWebActionSource;
  label: string;
  description: string;
}> = [
  {
    value: 'physical_store',
    label: 'Physical Store (POS / In-Person)',
    description: 'Transactions completed in person at a retail store or branch.',
  },
  {
    value: 'phone_call',
    label: 'Phone Call',
    description: 'Sales or leads completed over a telephone call.',
  },
  {
    value: 'system_generated',
    label: 'System Generated (CRM Stage / Back-Office)',
    description: 'Automated CRM lifecycle transitions, subscription renewals, or backend qualification.',
  },
  {
    value: 'email',
    label: 'Email',
    description: 'Conversions completed through email correspondence.',
  },
  {
    value: 'chat',
    label: 'Chat',
    description: 'Conversions completed via live human or support chat.',
  },
  {
    value: 'business_messaging',
    label: 'Business Messaging',
    description: 'Conversions from Messenger, Instagram Direct, or WhatsApp business threads.',
  },
  {
    value: 'app',
    label: 'Mobile App',
    description: 'Events originating inside a mobile application.',
  },
  {
    value: 'other',
    label: 'Other Non-Web Source',
    description: 'Offline or non-web conversions not covered by the specific channels above.',
  },
];

export const STANDARD_META_EVENTS = [
  'Purchase',
  'Lead',
  'CompleteRegistration',
  'Schedule',
  'Contact',
  'SubmitApplication',
  'Subscribe',
  'StartTrial',
  'FindLocation',
  'AddPaymentInfo',
  'InitiateCheckout',
  'AddToCart',
  'CustomizeProduct',
  'Donate',
] as const;

export type MetaFieldCategory =
  | 'event_core'
  | 'user_data_hashed'
  | 'user_data_recommended_hash'
  | 'user_data_unhashed'
  | 'custom_data';

export type MetaFieldKey =
  // Core event parameters
  | 'event_name'
  | 'event_time'
  | 'action_source'
  | 'event_id'
  // Hash-required customer information parameters (SHA-256)
  | 'em'
  | 'ph'
  | 'fn'
  | 'ln'
  | 'ge'
  | 'db'
  | 'ct'
  | 'st'
  | 'zp'
  | 'country'
  // Hash-recommended customer information parameter
  | 'external_id'
  // Non-hashable customer information parameters (MUST NOT be hashed)
  | 'client_ip_address'
  | 'client_user_agent'
  | 'fbc'
  | 'fbp'
  | 'subscription_id'
  | 'fb_login_id'
  | 'lead_id'
  | 'madid'
  // Custom data parameters
  | 'value'
  | 'currency'
  | 'order_id'
  | 'content_name'
  | 'content_category'
  | 'content_ids'
  | 'content_type'
  | 'num_items';

export interface MetaFieldDefinition {
  key: MetaFieldKey;
  label: string;
  category: MetaFieldCategory;
  requirementLevel: 'required' | 'conditional' | 'recommended' | 'optional';
  hashPolicy: 'required_sha256' | 'recommended_sha256' | 'never_hash' | 'not_applicable';
  sensitivePii: boolean;
  description: string;
}

export const META_FIELD_DEFINITIONS: ReadonlyArray<MetaFieldDefinition> = [
  {
    key: 'event_name',
    label: 'Event Name (event_name)',
    category: 'event_core',
    requirementLevel: 'required',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Standard Meta event (e.g., Purchase, Lead) or custom event name. Can also be set as a fixed value.',
  },
  {
    key: 'event_time',
    label: 'Event Date / Time (event_time)',
    category: 'event_core',
    requirementLevel: 'required',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'When the conversion happened. Converted to a 10-digit Unix timestamp in seconds.',
  },
  {
    key: 'action_source',
    label: 'Action Source (action_source)',
    category: 'event_core',
    requirementLevel: 'required',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Where the conversion occurred (e.g., physical_store, phone_call). Can also be set globally.',
  },
  {
    key: 'event_id',
    label: 'Event ID / Deduplication ID (event_id)',
    category: 'event_core',
    requirementLevel: 'recommended',
    hashPolicy: 'not_applicable',
    sensitivePii: true,
    description: 'Unique transaction or event identifier used by Meta to deduplicate retries and hybrid uploads.',
  },
  // Hash-required user_data
  {
    key: 'em',
    label: 'Email Address (user_data.em)',
    category: 'user_data_hashed',
    requirementLevel: 'recommended',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Trimmed, lowercased, and hashed with SHA-256 before export.',
  },
  {
    key: 'ph',
    label: 'Phone Number (user_data.ph)',
    category: 'user_data_hashed',
    requirementLevel: 'recommended',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Digits only including country code (leading zeros/symbols stripped), then SHA-256 hashed.',
  },
  {
    key: 'fn',
    label: 'First Name (user_data.fn)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Lowercased UTF-8 letters with punctuation/spaces removed, then SHA-256 hashed.',
  },
  {
    key: 'ln',
    label: 'Last Name (user_data.ln)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Lowercased UTF-8 letters with punctuation/spaces removed, then SHA-256 hashed.',
  },
  {
    key: 'ge',
    label: 'Gender (user_data.ge)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Normalized to single lowercase letter (f or m), then SHA-256 hashed.',
  },
  {
    key: 'db',
    label: 'Date of Birth (user_data.db)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Normalized to YYYYMMDD digits, then SHA-256 hashed.',
  },
  {
    key: 'ct',
    label: 'City (user_data.ct)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: false,
    description: 'Lowercased with spaces and punctuation removed, then SHA-256 hashed.',
  },
  {
    key: 'st',
    label: 'State / Region (user_data.st)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: false,
    description: 'Lowercased 2-letter state/province code or normalized region name, then SHA-256 hashed.',
  },
  {
    key: 'zp',
    label: 'Postal / ZIP Code (user_data.zp)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: true,
    description: 'Lowercased without spaces/hyphens (5-digit prefix for US ZIP+4), then SHA-256 hashed.',
  },
  {
    key: 'country',
    label: 'Country (user_data.country)',
    category: 'user_data_hashed',
    requirementLevel: 'optional',
    hashPolicy: 'required_sha256',
    sensitivePii: false,
    description: 'Lowercased 2-letter ISO 3166-1 alpha-2 country code (e.g., us, gb), then SHA-256 hashed.',
  },
  // Hash-recommended user_data
  {
    key: 'external_id',
    label: 'External / CRM ID (user_data.external_id)',
    category: 'user_data_recommended_hash',
    requirementLevel: 'optional',
    hashPolicy: 'recommended_sha256',
    sensitivePii: true,
    description: 'CRM contact or loyalty ID. Meta recommends SHA-256 hashing (enabled by default).',
  },
  // Non-hashable user_data
  {
    key: 'lead_id',
    label: 'Meta Lead ID (user_data.lead_id)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: '15–17 digit Meta Lead Ads ID. Must NEVER be hashed.',
  },
  {
    key: 'fbc',
    label: 'Meta Click ID (user_data.fbc)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'Formatted Click ID cookie (fb.1.timestamp.fbclid). Case-sensitive; must NEVER be hashed.',
  },
  {
    key: 'fbp',
    label: 'Meta Browser ID (user_data.fbp)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'Meta Pixel browser cookie (fb.1.timestamp.random). Must NEVER be hashed.',
  },
  {
    key: 'client_ip_address',
    label: 'Client IP Address (user_data.client_ip_address)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'IPv4 or IPv6 address. Must NEVER be hashed.',
  },
  {
    key: 'client_user_agent',
    label: 'Client User Agent (user_data.client_user_agent)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: false,
    description: 'Browser/device user agent when captured. Must NEVER be hashed.',
  },
  {
    key: 'subscription_id',
    label: 'Subscription ID (user_data.subscription_id)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'Subscription identifier for recurring billing events. Must NEVER be hashed.',
  },
  {
    key: 'fb_login_id',
    label: 'Facebook Login ID (user_data.fb_login_id)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'App-scoped Facebook Login ID. Must NEVER be hashed.',
  },
  {
    key: 'madid',
    label: 'Mobile Advertiser ID (user_data.madid)',
    category: 'user_data_unhashed',
    requirementLevel: 'optional',
    hashPolicy: 'never_hash',
    sensitivePii: true,
    description: 'Android AAID or iOS IDFA for app/offline matching. Must NEVER be hashed.',
  },
  // Custom data
  {
    key: 'value',
    label: 'Conversion Value (custom_data.value)',
    category: 'custom_data',
    requirementLevel: 'conditional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Numeric monetary amount (e.g., 149.99). Required for Purchase events.',
  },
  {
    key: 'currency',
    label: 'Currency Code (custom_data.currency)',
    category: 'custom_data',
    requirementLevel: 'conditional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: '3-letter ISO 4217 code (e.g., USD, EUR, GBP). Required for Purchase events.',
  },
  {
    key: 'order_id',
    label: 'Order / Transaction ID (custom_data.order_id)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: true,
    description: 'CRM invoice, receipt, or POS order identifier inside custom_data.',
  },
  {
    key: 'content_name',
    label: 'Content / Product Name (custom_data.content_name)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Product, plan, or service title.',
  },
  {
    key: 'content_category',
    label: 'Content Category (custom_data.content_category)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Product or service category.',
  },
  {
    key: 'content_ids',
    label: 'Content / SKU IDs (custom_data.content_ids)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'SKU or product IDs (serialized as an array of strings).',
  },
  {
    key: 'content_type',
    label: 'Content Type (custom_data.content_type)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Typically "product" or "product_group".',
  },
  {
    key: 'num_items',
    label: 'Number of Items (custom_data.num_items)',
    category: 'custom_data',
    requirementLevel: 'optional',
    hashPolicy: 'not_applicable',
    sensitivePii: false,
    description: 'Integer item quantity.',
  },
];

export const META_FIELD_MAP: ReadonlyMap<MetaFieldKey, MetaFieldDefinition> = new Map(
  META_FIELD_DEFINITIONS.map((def) => [def.key, def])
);

export const HASH_REQUIRED_USER_FIELDS = new Set<MetaFieldKey>([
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
]);

export const NEVER_HASH_USER_FIELDS = new Set<MetaFieldKey>([
  'client_ip_address',
  'client_user_agent',
  'fbc',
  'fbp',
  'subscription_id',
  'fb_login_id',
  'lead_id',
  'madid',
]);

export const ALL_USER_DATA_FIELDS = new Set<MetaFieldKey>([
  ...HASH_REQUIRED_USER_FIELDS,
  'external_id',
  ...NEVER_HASH_USER_FIELDS,
]);

export const STRONG_MATCH_USER_FIELDS = new Set<MetaFieldKey>([
  'em',
  'ph',
  'external_id',
  'lead_id',
  'fbc',
  'fbp',
  'fb_login_id',
  'madid',
]);

export const ISO_4217_CURRENCIES = new Set<string>([
  'AED', 'ARS', 'AUD', 'BDT', 'BGN', 'BHD', 'BOB', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CZK', 'DKK', 'DOP', 'DZD', 'EGP', 'EUR', 'GBP', 'GHS', 'GTQ', 'HKD',
  'HNL', 'HRK', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KRW',
  'KWD', 'KZT', 'LBP', 'LKR', 'MAD', 'MXN', 'MYR', 'NGN', 'NIO', 'NOK', 'NZD', 'OMR',
  'PAB', 'PEN', 'PHP', 'PKR', 'PLN', 'PYG', 'QAR', 'RON', 'RSD', 'RUB', 'SAR', 'SEK',
  'SGD', 'THB', 'TND', 'TRY', 'TWD', 'UAH', 'UGX', 'USD', 'UYU', 'VEF', 'VES', 'VND',
  'ZAR',
]);

export const ISO_3166_ALPHA2_COUNTRIES = new Set<string>([
  'ad', 'ae', 'af', 'ag', 'ai', 'al', 'am', 'ao', 'aq', 'ar', 'as', 'at', 'au', 'aw', 'ax', 'az',
  'ba', 'bb', 'bd', 'be', 'bf', 'bg', 'bh', 'bi', 'bj', 'bl', 'bm', 'bn', 'bo', 'bq', 'br', 'bs', 'bt', 'bv', 'bw', 'by', 'bz',
  'ca', 'cc', 'cd', 'cf', 'cg', 'ch', 'ci', 'ck', 'cl', 'cm', 'cn', 'co', 'cr', 'cu', 'cv', 'cw', 'cx', 'cy', 'cz',
  'de', 'dj', 'dk', 'dm', 'do', 'dz', 'ec', 'ee', 'eg', 'eh', 'er', 'es', 'et', 'fi', 'fj', 'fk', 'fm', 'fo', 'fr',
  'ga', 'gb', 'gd', 'ge', 'gf', 'gg', 'gh', 'gi', 'gl', 'gm', 'gn', 'gp', 'gq', 'gr', 'gs', 'gt', 'gu', 'gw', 'gy',
  'hk', 'hm', 'hn', 'hr', 'ht', 'hu', 'id', 'ie', 'il', 'im', 'in', 'io', 'iq', 'ir', 'is', 'it', 'je', 'jm', 'jo', 'jp',
  'ke', 'kg', 'kh', 'ki', 'km', 'kn', 'kp', 'kr', 'kw', 'ky', 'kz', 'la', 'lb', 'lc', 'li', 'lk', 'lr', 'ls', 'lt', 'lu', 'lv', 'ly',
  'ma', 'mc', 'md', 'me', 'mf', 'mg', 'mh', 'mk', 'ml', 'mm', 'mn', 'mo', 'mp', 'mq', 'mr', 'ms', 'mt', 'mu', 'mv', 'mw', 'mx', 'my', 'mz',
  'na', 'nc', 'ne', 'nf', 'ng', 'ni', 'nl', 'no', 'np', 'nr', 'nu', 'nz', 'om', 'pa', 'pe', 'pf', 'pg', 'ph', 'pk', 'pl', 'pm', 'pn', 'pr', 'ps', 'pt', 'pw', 'py',
  'qa', 're', 'ro', 'rs', 'ru', 'rw', 'sa', 'sb', 'sc', 'sd', 'se', 'sg', 'sh', 'si', 'sj', 'sk', 'sl', 'sm', 'sn', 'so', 'sr', 'ss', 'st', 'sv', 'sx', 'sy', 'sz',
  'tc', 'td', 'tf', 'tg', 'th', 'tj', 'tk', 'tl', 'tm', 'tn', 'to', 'tr', 'tt', 'tv', 'tw', 'tz', 'ua', 'ug', 'um', 'us', 'uy', 'uz',
  'va', 'vc', 've', 'vg', 'vi', 'vn', 'vu', 'wf', 'ws', 'ye', 'yt', 'za', 'zm', 'zw',
]);

export const COUNTRY_NAME_ALIASES: Readonly<Record<string, string>> = {
  usa: 'us',
  unitedstates: 'us',
  unitedstatesofamerica: 'us',
  uk: 'gb',
  unitedkingdom: 'gb',
  greatbritain: 'gb',
  england: 'gb',
  canada: 'ca',
  australia: 'au',
  germany: 'de',
  deutschland: 'de',
  france: 'fr',
  spain: 'es',
  espana: 'es',
  italy: 'it',
  italia: 'it',
  netherlands: 'nl',
  poland: 'pl',
  polska: 'pl',
  sweden: 'se',
  norway: 'no',
  denmark: 'dk',
  switzerland: 'ch',
  austria: 'at',
  belgium: 'be',
  ireland: 'ie',
  portugal: 'pt',
  brazil: 'br',
  brasil: 'br',
  mexico: 'mx',
  japan: 'jp',
  india: 'in',
  singapore: 'sg',
  newzealand: 'nz',
  unitedarabemirates: 'ae',
  uae: 'ae',
};

export const US_STATE_ALIASES: Readonly<Record<string, string>> = {
  alabama: 'al', alaska: 'ak', arizona: 'az', arkansas: 'ar', california: 'ca',
  colorado: 'co', connecticut: 'ct', delaware: 'de', florida: 'fl', georgia: 'ga',
  hawaii: 'hi', idaho: 'id', illinois: 'il', indiana: 'in', iowa: 'ia',
  kansas: 'ks', kentucky: 'ky', louisiana: 'la', maine: 'me', maryland: 'md',
  massachusetts: 'ma', michigan: 'mi', minnesota: 'mn', mississippi: 'ms', missouri: 'mo',
  montana: 'mt', nebraska: 'ne', nevada: 'nv', newhampshire: 'nh', newjersey: 'nj',
  newmexico: 'nm', newyork: 'ny', northcarolina: 'nc', northdakota: 'nd', ohio: 'oh',
  oklahoma: 'ok', oregon: 'or', pennsylvania: 'pa', rhodeisland: 'ri', southcarolina: 'sc',
  southdakota: 'sd', tennessee: 'tn', texas: 'tx', utah: 'ut', vermont: 'vt',
  virginia: 'va', washington: 'wa', westvirginia: 'wv', wisconsin: 'wi', wyoming: 'wy',
  districtofcolumbia: 'dc',
};

export const COMMON_TIMEZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New_York (US Eastern)' },
  { value: 'America/Chicago', label: 'America/Chicago (US Central)' },
  { value: 'America/Denver', label: 'America/Denver (US Mountain)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (US Pacific)' },
  { value: 'America/Toronto', label: 'America/Toronto (Canada Eastern)' },
  { value: 'America/Sao_Paulo', label: 'America/Sao_Paulo (Brazil)' },
  { value: 'Europe/London', label: 'Europe/London (UK)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (Central Europe)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (France)' },
  { value: 'Europe/Warsaw', label: 'Europe/Warsaw (Poland)' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid (Spain)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (UAE)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (India)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (Singapore)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (Japan)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (Australia Eastern)' },
];
