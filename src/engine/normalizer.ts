import {
  COUNTRY_NAME_ALIASES,
  HASH_REQUIRED_USER_FIELDS,
  ISO_3166_ALPHA2_COUNTRIES,
  NEVER_HASH_USER_FIELDS,
  US_STATE_ALIASES,
  type MetaFieldKey,
} from './metaSpec';

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z0-9]{2,}$/i;
const IPV4_RE =
  /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_RE = /^[0-9a-f:]{2,39}$/i;
const PLACEHOLDER_STRINGS = new Set([
  'null',
  'undefined',
  'n/a',
  'na',
  'none',
  'unknown',
  '-',
  '--',
]);

export function isSha256Hex(value: string): boolean {
  return SHA256_HEX_RE.test(value.trim());
}

export async function sha256Hex(
  input: string,
  cache?: Map<string, string>
): Promise<string> {
  if (cache) {
    const hit = cache.get(input);
    if (hit !== undefined) {
      return hit;
    }
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }

  if (cache) {
    cache.set(input, hex);
  }
  return hex;
}

export interface IdentifierNormalizeOptions {
  defaultPhoneCountryCode?: string;
  hashExternalId?: boolean;
  columnMarkedAlreadyHashed?: boolean;
}

export interface IdentifierNormalizeResult {
  isEmpty: boolean;
  valid: boolean;
  normalized: string;
  outputValue: string;
  wasHashed: boolean;
  wasAlreadyHashed: boolean;
  errorCode?: string;
  errorMessage?: string;
  recommendation?: string;
  warningCode?: string;
  warningMessage?: string;
  warningRecommendation?: string;
}

function normalizeDobDigits(raw: string): { valid: boolean; digits: string } {
  const trimmed = raw.trim();
  let yearStr = '';
  let monthStr = '';
  let dayStr = '';

  const compactMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);
  if (compactMatch) {
    [, yearStr, monthStr, dayStr] = compactMatch;
  } else {
    const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
    if (isoMatch) {
      yearStr = isoMatch[1];
      monthStr = isoMatch[2].padStart(2, '0');
      dayStr = isoMatch[3].padStart(2, '0');
    } else {
      return { valid: false, digits: '' };
    }
  }

  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, digits: '' };
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return { valid: false, digits: '' };
  }

  return { valid: true, digits: `${yearStr}${monthStr}${dayStr}` };
}

export async function normalizeAndPrepareUserField(
  field: MetaFieldKey,
  rawValue: string,
  options: IdentifierNormalizeOptions = {},
  hashCache?: Map<string, string>
): Promise<IdentifierNormalizeResult> {
  const trimmed = rawValue.trim();
  if (!trimmed || PLACEHOLDER_STRINGS.has(trimmed.toLowerCase())) {
    return {
      isEmpty: true,
      valid: true,
      normalized: '',
      outputValue: '',
      wasHashed: false,
      wasAlreadyHashed: false,
    };
  }

  const mustNeverHash = NEVER_HASH_USER_FIELDS.has(field);
  const mustHash = HASH_REQUIRED_USER_FIELDS.has(field);
  const shouldHashExternalId =
    field === 'external_id' && (options.hashExternalId ?? true);

  // Guard 1: Non-hashable Meta fields must NEVER be hashed
  if (mustNeverHash) {
    if (options.columnMarkedAlreadyHashed || isSha256Hex(trimmed)) {
      return {
        isEmpty: false,
        valid: false,
        normalized: trimmed,
        outputValue: '',
        wasHashed: false,
        wasAlreadyHashed: true,
        errorCode: 'NON_HASHABLE_FIELD_HASHED',
        errorMessage: `Meta specifies that "${field}" must never be SHA-256 hashed, yet this value appears hashed or is marked pre-hashed.`,
        recommendation: `Provide the raw, unhashed ${field} value or unmap this column.`,
      };
    }

    if (field === 'client_ip_address') {
      const isValidIp = IPV4_RE.test(trimmed) || (trimmed.includes(':') && IPV6_RE.test(trimmed));
      if (!isValidIp) {
        return {
          isEmpty: false,
          valid: false,
          normalized: trimmed,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_IP_ADDRESS',
          errorMessage: 'This IP address is not a valid IPv4 or IPv6 format.',
          recommendation: 'Supply a valid client IP address (e.g., 192.0.2.10) or leave the cell blank.',
        };
      }
    }

    if (field === 'lead_id' && !/^\d{8,25}$/.test(trimmed)) {
      return {
        isEmpty: false,
        valid: false,
        normalized: trimmed,
        outputValue: '',
        wasHashed: false,
        wasAlreadyHashed: false,
        errorCode: 'INVALID_LEAD_ID',
        errorMessage: 'Meta Lead IDs should contain numeric digits only (typically 15–17 digits).',
        recommendation: 'Map your numeric Meta Lead Ads ID to lead_id, or map CRM IDs to external_id instead.',
      };
    }

    let warningCode: string | undefined;
    let warningMessage: string | undefined;
    let warningRecommendation: string | undefined;

    if ((field === 'fbc' || field === 'fbp') && !trimmed.startsWith('fb.')) {
      warningCode = 'UNUSUAL_FB_COOKIE_FORMAT';
      warningMessage = `Meta ${field} values normally start with "fb.1.<timestamp>." (case-sensitive for fbc).`;
      warningRecommendation = `Verify this column stores the formatted ${field} parameter rather than a raw URL query string.`;
    }

    return {
      isEmpty: false,
      valid: true,
      // Crucial: preserve exact case on fbc/client_user_agent/etc.
      normalized: trimmed,
      outputValue: trimmed,
      wasHashed: false,
      wasAlreadyHashed: false,
      warningCode,
      warningMessage,
      warningRecommendation,
    };
  }

  // Guard 2: Prevent accidental double hashing when input is already a 64-char SHA-256 hex digest
  if (isSha256Hex(trimmed)) {
    const lowerHex = trimmed.toLowerCase();
    return {
      isEmpty: false,
      valid: true,
      normalized: lowerHex,
      outputValue: lowerHex,
      wasHashed: false,
      wasAlreadyHashed: true,
    };
  }

  if (options.columnMarkedAlreadyHashed) {
    return {
      isEmpty: false,
      valid: false,
      normalized: trimmed,
      outputValue: '',
      wasHashed: false,
      wasAlreadyHashed: false,
      errorCode: 'INVALID_PREHASHED_SHA256',
      errorMessage: `This column is marked "Already SHA-256 hashed", but the value is not a 64-character hexadecimal SHA-256 hash.`,
      recommendation: 'Uncheck "Already hashed" for this column so Meta Event Preflight can normalize and hash it, or supply valid 64-character hex digests.',
    };
  }

  // Field-by-field Meta CAPI normalization before SHA-256 hashing
  let normalized = '';
  let warningCode: string | undefined;
  let warningMessage: string | undefined;
  let warningRecommendation: string | undefined;

  switch (field) {
    case 'em': {
      const candidate = trimmed.toLowerCase();
      if (!EMAIL_RE.test(candidate) || candidate.includes('..')) {
        return {
          isEmpty: false,
          valid: false,
          normalized: candidate,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_EMAIL',
          errorMessage: 'This email address does not appear valid.',
          recommendation: 'Correct the email syntax (for example, name@company.example) or clear the cell if unknown.',
        };
      }
      normalized = candidate;
      break;
    }

    case 'ph': {
      // Reject alphabetic characters (such as "ext 123" or words)
      if (/[a-z]/i.test(trimmed)) {
        return {
          isEmpty: false,
          valid: false,
          normalized: '',
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_PHONE_CHARACTERS',
          errorMessage: 'This phone number contains letters or extension text.',
          recommendation: 'Keep only the telephone number and country code without extensions (e.g., +1 555-019-2834).',
        };
      }

      const hasExplicitPlus = trimmed.startsWith('+');
      const hasDoubleZeroIntl = trimmed.startsWith('00');
      let digitsOnly = trimmed.replace(/\D/g, '');
      // Strip leading zeros per Meta CAPI specification
      digitsOnly = digitsOnly.replace(/^0+/, '');

      if (digitsOnly.length < 7 || digitsOnly.length > 15) {
        return {
          isEmpty: false,
          valid: false,
          normalized: digitsOnly,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_PHONE_LENGTH',
          errorMessage: 'This phone number does not have a valid international digit count (7–15 digits).',
          recommendation: 'Provide a full phone number including country code (for example, +1 555 010 1234).',
        };
      }

      const configuredDialCode = (options.defaultPhoneCountryCode ?? '').replace(/\D/g, '');

      if (!hasExplicitPlus && !hasDoubleZeroIntl) {
        if (configuredDialCode) {
          // Prepend explicit user-configured country code if not already prefixed for standard 10-digit numbers
          if (configuredDialCode === '1' && digitsOnly.length === 11 && digitsOnly.startsWith('1')) {
            normalized = digitsOnly;
          } else if (digitsOnly.length <= 10) {
            normalized = `${configuredDialCode}${digitsOnly}`;
          } else {
            normalized = digitsOnly;
          }
        } else if (digitsOnly.length <= 10) {
          return {
            isEmpty: false,
            valid: false,
            normalized: digitsOnly,
            outputValue: '',
            wasHashed: false,
            wasAlreadyHashed: false,
            errorCode: 'PHONE_MISSING_COUNTRY_CODE',
            errorMessage: 'This phone number needs a country code.',
            recommendation: 'Include a +country prefix in the CSV (e.g., +1 or +44) or select a Default Phone Country Code in Mapping settings.',
          };
        } else {
          normalized = digitsOnly;
          warningCode = 'PHONE_ASSUMED_COUNTRY_PREFIX';
          warningMessage = 'Phone number had no "+" sign; verify its leading digits already include the country code.';
          warningRecommendation = 'Format international numbers with a leading "+" or confirm the Default Phone Country Code setting.';
        }
      } else {
        normalized = digitsOnly;
      }
      break;
    }

    case 'fn':
    case 'ln': {
      // Meta spec: lowercase UTF-8 letters, strip whitespace, punctuation, and symbols
      normalized = trimmed.toLowerCase().replace(/[\s\p{P}\p{S}\d]+/gu, '');
      if (!normalized) {
        return {
          isEmpty: false,
          valid: false,
          normalized: '',
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_NAME',
          errorMessage: `The ${field === 'fn' ? 'first' : 'last'} name contains no alphabetic characters after removing punctuation.`,
          recommendation: 'Supply a valid customer name or leave the cell empty.',
        };
      }
      break;
    }

    case 'ge': {
      const clean = trimmed.toLowerCase().replace(/[^a-z]/g, '');
      if (clean === 'f' || clean === 'female' || clean === 'woman') {
        normalized = 'f';
      } else if (clean === 'm' || clean === 'male' || clean === 'man') {
        normalized = 'm';
      } else {
        return {
          isEmpty: false,
          valid: false,
          normalized: clean,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_GENDER',
          errorMessage: 'Meta gender parameter (ge) only accepts "f" (female) or "m" (male).',
          recommendation: 'Normalize gender values to f/m or leave unsupported values blank so they are omitted.',
        };
      }
      break;
    }

    case 'db': {
      const dob = normalizeDobDigits(trimmed);
      if (!dob.valid) {
        return {
          isEmpty: false,
          valid: false,
          normalized: trimmed,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_DOB',
          errorMessage: 'Date of birth must be formatted unambiguously as YYYYMMDD or YYYY-MM-DD.',
          recommendation: 'Format dates of birth as YYYY-MM-DD (for example, 1988-07-24) or YYYYMMDD.',
        };
      }
      normalized = dob.digits;
      break;
    }

    case 'ct': {
      normalized = trimmed.toLowerCase().replace(/[\s\p{P}\p{S}\d]+/gu, '');
      if (!normalized) {
        return {
          isEmpty: false,
          valid: false,
          normalized: '',
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_CITY',
          errorMessage: 'City name contains no valid letters.',
          recommendation: 'Provide a valid city name or leave the cell empty.',
        };
      }
      break;
    }

    case 'st': {
      const compact = trimmed.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
      normalized = US_STATE_ALIASES[compact] ?? compact;
      if (!normalized) {
        return {
          isEmpty: false,
          valid: false,
          normalized: '',
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_STATE',
          errorMessage: 'State/region value is invalid.',
          recommendation: 'Use a 2-letter state or province code (e.g., CA, NY, ON).',
        };
      }
      break;
    }

    case 'zp': {
      // US ZIP+4 rule per Meta spec: use first 5 digits only
      const usZipPlus4 = /^(\d{5})-\d{4}$/.exec(trimmed);
      if (usZipPlus4) {
        normalized = usZipPlus4[1];
      } else {
        normalized = trimmed.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
      }
      if (normalized.length < 2 || normalized.length > 12) {
        return {
          isEmpty: false,
          valid: false,
          normalized,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_POSTAL_CODE',
          errorMessage: 'Postal/ZIP code format does not appear valid.',
          recommendation: 'Supply a valid postal or ZIP code preserving leading zeros (e.g., 02138 or W1J 7DZ).',
        };
      }
      break;
    }

    case 'country': {
      const compact = trimmed.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
      const candidate = COUNTRY_NAME_ALIASES[compact] ?? compact;
      if (!ISO_3166_ALPHA2_COUNTRIES.has(candidate)) {
        return {
          isEmpty: false,
          valid: false,
          normalized: candidate,
          outputValue: '',
          wasHashed: false,
          wasAlreadyHashed: false,
          errorCode: 'INVALID_COUNTRY_CODE',
          errorMessage: `"${trimmed}" is not a recognized 2-letter ISO country code.`,
          recommendation: 'Use a 2-letter ISO 3166-1 alpha-2 code such as US, GB, CA, DE, FR, or AU.',
        };
      }
      normalized = candidate;
      break;
    }

    case 'external_id': {
      normalized = trimmed;
      break;
    }

    default: {
      normalized = trimmed;
      break;
    }
  }

  if (mustHash || shouldHashExternalId) {
    const hashed = await sha256Hex(normalized, hashCache);
    return {
      isEmpty: false,
      valid: true,
      normalized,
      outputValue: hashed,
      wasHashed: true,
      wasAlreadyHashed: false,
      warningCode,
      warningMessage,
      warningRecommendation,
    };
  }

  return {
    isEmpty: false,
    valid: true,
    normalized,
    outputValue: normalized,
    wasHashed: false,
    wasAlreadyHashed: false,
    warningCode,
    warningMessage,
    warningRecommendation,
  };
}
