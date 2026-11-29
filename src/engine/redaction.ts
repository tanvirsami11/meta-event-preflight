import { META_FIELD_MAP, type MetaFieldKey } from './metaSpec';

const EMAIL_LIKE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DIGITS_HEAVY_RE = /^[+\d()\s.-]{6,}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function maskEmailValue(value: string): string {
  const trimmed = value.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) {
    return maskGenericIdentifier(trimmed);
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const localPrefix = local.slice(0, 1);
  const dotIndex = domain.lastIndexOf('.');
  const domainMasked =
    dotIndex > 0
      ? `${domain.slice(0, 1)}***${domain.slice(dotIndex)}`
      : `${domain.slice(0, 1)}***`;
  return `${localPrefix}***@${domainMasked}`;
}

export function maskPhoneValue(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 0) {
    return '***';
  }
  if (digits.length <= 3) {
    return '***';
  }
  const tail = digits.slice(-2);
  const prefix = value.trim().startsWith('+') ? '+***' : '***';
  return `${prefix}${tail}`;
}

export function maskGenericIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  if (SHA256_HEX_RE.test(trimmed)) {
    return `${trimmed.slice(0, 8)}…${trimmed.slice(-6)} (sha256)`;
  }
  if (trimmed.length <= 3) {
    return `${trimmed[0]}**`;
  }
  if (trimmed.length <= 6) {
    return `${trimmed.slice(0, 1)}***${trimmed.slice(-1)}`;
  }
  return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
}

export function maskValueForField(
  rawValue: string,
  targetField?: MetaFieldKey | null,
  sourceHeader?: string
): string {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return '';
  }

  if (SHA256_HEX_RE.test(trimmed)) {
    return `${trimmed.slice(0, 8)}…${trimmed.slice(-6)} (sha256)`;
  }

  if (targetField) {
    const def = META_FIELD_MAP.get(targetField);
    if (targetField === 'em') {
      return maskEmailValue(trimmed);
    }
    if (targetField === 'ph') {
      return maskPhoneValue(trimmed);
    }
    if (targetField === 'db') {
      return '****-**-**';
    }
    if (targetField === 'fn' || targetField === 'ln') {
      return `${trimmed.slice(0, 1)}***`;
    }
    if (targetField === 'zp') {
      return trimmed.length > 2 ? `${trimmed.slice(0, 2)}***` : '***';
    }
    if (def && !def.sensitivePii) {
      // Double-check the raw cell doesn't accidentally hold an email or phone number
      if (EMAIL_LIKE_RE.test(trimmed)) {
        return maskEmailValue(trimmed);
      }
      return trimmed;
    }
    return maskGenericIdentifier(trimmed);
  }

  // Unmapped column sample inspection: redact anything resembling PII
  const headerNorm = (sourceHeader ?? '').toLowerCase();
  if (EMAIL_LIKE_RE.test(trimmed) || headerNorm.includes('mail')) {
    return maskEmailValue(trimmed);
  }
  if (
    headerNorm.includes('phone') ||
    headerNorm.includes('mobile') ||
    headerNorm.includes('tel')
  ) {
    return maskPhoneValue(trimmed);
  }
  if (
    headerNorm.includes('name') ||
    headerNorm.includes('id') ||
    headerNorm.includes('zip') ||
    headerNorm.includes('postal') ||
    headerNorm.includes('ip') ||
    headerNorm.includes('fb') ||
    headerNorm.includes('dob') ||
    headerNorm.includes('birth') ||
    headerNorm.includes('note') ||
    headerNorm.includes('address') ||
    DIGITS_HEAVY_RE.test(trimmed)
  ) {
    return maskGenericIdentifier(trimmed);
  }

  return trimmed.length > 32 ? `${trimmed.slice(0, 24)}…` : trimmed;
}
