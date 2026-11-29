import { META_SPEC_REFERENCE, type NonWebActionSource } from './metaSpec';
import type { DateFormatPreference } from './types';

export interface TimestampParseResult {
  valid: boolean;
  unixSeconds: number | null;
  isoPreview: string;
  errorCode?: string;
  errorMessage?: string;
  recommendation?: string;
  warningCode?: string;
  warningMessage?: string;
  warningRecommendation?: string;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() + 1 === month &&
    probe.getUTCDate() === day
  );
}

function isValidClockTime(hour: number, minute: number, second: number): boolean {
  return (
    hour >= 0 &&
    hour <= 23 &&
    minute >= 0 &&
    minute <= 59 &&
    second >= 0 &&
    second <= 59
  );
}

/**
 * Converts wall-clock date/time components in a specific IANA timezone to UTC Unix seconds
 * without relying on the host browser's local timezone.
 */
export function wallTimeInTimeZoneToUnixSeconds(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): number | null {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC' || timeZone === 'Z') {
    return Math.floor(Date.UTC(year, month - 1, day, hour, minute, second) / 1000);
  }

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return null;
  }

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);

  const computeOffsetMsAt = (utcMs: number): number => {
    const parts = formatter.formatToParts(new Date(utcMs));
    let pYear = 0;
    let pMonth = 0;
    let pDay = 0;
    let pHour = 0;
    let pMinute = 0;
    let pSecond = 0;
    for (const part of parts) {
      if (part.type === 'year') pYear = Number(part.value);
      else if (part.type === 'month') pMonth = Number(part.value);
      else if (part.type === 'day') pDay = Number(part.value);
      else if (part.type === 'hour') pHour = Number(part.value) % 24;
      else if (part.type === 'minute') pMinute = Number(part.value);
      else if (part.type === 'second') pSecond = Number(part.value);
    }
    const zonedWallAsUtcMs = Date.UTC(pYear, pMonth - 1, pDay, pHour, pMinute, pSecond);
    return zonedWallAsUtcMs - utcMs;
  };

  // Two-pass refinement handles DST transitions accurately
  const firstOffset = computeOffsetMsAt(targetAsUtcMs);
  const candidateUtcMs = targetAsUtcMs - firstOffset;
  const secondOffset = computeOffsetMsAt(candidateUtcMs);
  const finalUtcMs = targetAsUtcMs - secondOffset;

  return Math.floor(finalUtcMs / 1000);
}

function checkMetaEventAgeConstraints(
  unixSeconds: number,
  referenceNowUnix: number,
  actionSource?: NonWebActionSource | null,
  existingWarning?: {
    warningCode?: string;
    warningMessage?: string;
    warningRecommendation?: string;
  }
): TimestampParseResult {
  const isoPreview = new Date(unixSeconds * 1000).toISOString();

  // Allow up to 5 minutes of clock drift; beyond that, Meta rejects future events
  if (unixSeconds > referenceNowUnix + 300) {
    return {
      valid: false,
      unixSeconds,
      isoPreview,
      errorCode: 'EVENT_TIME_IN_FUTURE',
      errorMessage:
        'This event date is in the future. Meta Conversions API rejects future-dated events.',
      recommendation:
        'Verify the date, year, and selected timezone so event_time reflects a past conversion.',
    };
  }

  const ageSeconds = referenceNowUnix - unixSeconds;
  const sevenDaysSeconds = META_SPEC_REFERENCE.standardFreshnessWindowDays * 86_400;
  const sixtyTwoDaysSeconds = META_SPEC_REFERENCE.physicalStoreGuidanceWindowDays * 86_400;

  if (ageSeconds > sevenDaysSeconds) {
    const daysFloor = Math.floor(ageSeconds / 86_400);
    const agePhrase = daysFloor <= 7 ? 'more than 7 days' : `${daysFloor} days`;

    if (actionSource === 'physical_store') {
      if (ageSeconds > sixtyTwoDaysSeconds) {
        const storeAgePhrase = daysFloor <= 62 ? 'more than 62 days' : `${daysFloor} days`;
        return {
          valid: false,
          unixSeconds: null,
          isoPreview,
          errorCode: 'PHYSICAL_STORE_OLDER_THAN_62_DAYS',
          errorMessage: `Physical-store event occurred ${storeAgePhrase} ago, exceeding Meta's 7-day Conversions API request rejection limit (and also beyond Meta's separate 62-day physical_store upload/attribution timing guidance). Excluded from valid CAPI JSON so it cannot trigger a full-batch rejection.`,
          recommendation:
            'Keep this row out of Conversions API /events payloads. Upload physical_store transactions within 7 days of occurrence (ideally daily); separate 62-day offline guidance is an attribution/upload timing recommendation and never overrides the 7-day CAPI batch rejection rule.',
        };
      }

      return {
        valid: false,
        unixSeconds: null,
        isoPreview,
        errorCode: 'EVENT_TIME_OLDER_THAN_7_DAYS',
        errorMessage: `Physical-store event occurred ${agePhrase} ago, exceeding Meta's 7-day Conversions API request limit. Excluded from valid CAPI JSON because a single event older than 7 days causes Meta to reject the entire request batch.`,
        recommendation:
          'Exclude events older than 7 days from standard CAPI /events requests and upload in-store sales within 7 days (ideally daily). Note: Meta separately references a 62-day window for physical_store upload/attribution timing guidance, which is not a blanket override of the 7-day CAPI request rejection rule.',
      };
    }

    return {
      valid: false,
      unixSeconds: null,
      isoPreview,
      errorCode: 'EVENT_TIME_OLDER_THAN_7_DAYS',
      errorMessage: `Event occurred ${agePhrase} ago, exceeding Meta's 7-day Conversions API limit. Events older than 7 days are excluded because Meta rejects the entire request batch when any event_time is more than 7 days in the past.`,
      recommendation:
        'Remove or keep this historical row excluded from CAPI /events submissions, and send conversions within 7 days of occurrence (passing preflight checks does not guarantee Meta acceptance or attribution).',
    };
  }

  return {
    valid: true,
    unixSeconds,
    isoPreview,
    warningCode: existingWarning?.warningCode,
    warningMessage: existingWarning?.warningMessage,
    warningRecommendation: existingWarning?.warningRecommendation,
  };
}

export function parseEventTimestamp(
  rawValue: string,
  formatPreference: DateFormatPreference,
  timezone: string,
  referenceNowUnix = Math.floor(Date.now() / 1000),
  actionSource?: NonWebActionSource | null
): TimestampParseResult {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      valid: false,
      unixSeconds: null,
      isoPreview: '',
      errorCode: 'MISSING_EVENT_TIME',
      errorMessage: 'This row has no event date.',
      recommendation: 'Provide a valid conversion timestamp or date for every row.',
    };
  }

  // Case 1: Pure numeric timestamp
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'INVALID_NUMERIC_TIMESTAMP',
        errorMessage: 'Numeric timestamp must be a positive Unix timestamp.',
        recommendation: 'Supply a 10-digit Unix timestamp in seconds or an ISO 8601 date string.',
      };
    }

    const integerDigits = trimmed.replace(/\..*$/, '').length;

    // 13-digit Unix milliseconds check — never silently confuse ms with seconds
    if (integerDigits >= 12 && integerDigits <= 14) {
      if (formatPreference === 'UNIX_MILLISECONDS') {
        const convertedSec = Math.floor(numeric / 1000);
        return checkMetaEventAgeConstraints(convertedSec, referenceNowUnix, actionSource);
      }
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'TIMESTAMP_IN_MILLISECONDS',
        errorMessage: 'This numeric timestamp has 13 digits (milliseconds), whereas Meta requires 10-digit Unix seconds.',
        recommendation: 'Select "Unix Milliseconds (divide by 1000)" in Date Format settings or export 10-digit Unix seconds.',
      };
    }

    if (integerDigits === 10 || (numeric >= 946_684_800 && numeric <= 4_102_444_800)) {
      if (
        formatPreference !== 'auto' &&
        formatPreference !== 'UNIX_SECONDS'
      ) {
        // Still allow unambiguous 10-digit Unix seconds if user explicitly chose UNIX_SECONDS or auto
      }
      return checkMetaEventAgeConstraints(Math.floor(numeric), referenceNowUnix, actionSource);
    }

    return {
      valid: false,
      unixSeconds: null,
      isoPreview: '',
      errorCode: 'INVALID_NUMERIC_TIMESTAMP',
      errorMessage: `"${trimmed}" is not a valid 10-digit Unix timestamp in seconds.`,
      recommendation: 'Use a 10-digit Unix timestamp in seconds (e.g., 1764300000) or a calendar date string.',
    };
  }

  if (formatPreference === 'UNIX_SECONDS' || formatPreference === 'UNIX_MILLISECONDS') {
    return {
      valid: false,
      unixSeconds: null,
      isoPreview: '',
      errorCode: 'EXPECTED_NUMERIC_UNIX_TIMESTAMP',
      errorMessage: 'Date Format is set to Unix timestamp, but this row contains a formatted date string.',
      recommendation: 'Switch Date Format to "Auto-detect" or match the date order in your CSV.',
    };
  }

  // Case 2: ISO 8601 datetime WITH explicit UTC/offset (Z or ±HH:MM / ±HHMM) — unambiguous instant
  const isoWithOffsetRe =
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|([+-])(\d{2}):?(\d{2}))$/i;
  const isoOffsetMatch = isoWithOffsetRe.exec(trimmed);
  if (isoOffsetMatch) {
    const year = Number(isoOffsetMatch[1]);
    const month = Number(isoOffsetMatch[2]);
    const day = Number(isoOffsetMatch[3]);
    const hour = Number(isoOffsetMatch[4]);
    const minute = Number(isoOffsetMatch[5]);
    const second = isoOffsetMatch[6] ? Number(isoOffsetMatch[6]) : 0;

    if (!isValidCalendarDate(year, month, day) || !isValidClockTime(hour, minute, second)) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'INVALID_CALENDAR_DATE',
        errorMessage: 'The calendar date or time values in this timestamp do not exist.',
        recommendation: 'Fix out-of-range month, day, or clock values (such as February 30).',
      };
    }

    const baseUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
    const zoneToken = isoOffsetMatch[7];
    let finalUnixSeconds: number;

    if (zoneToken.toUpperCase() === 'Z') {
      finalUnixSeconds = Math.floor(baseUtcMs / 1000);
    } else {
      const sign = isoOffsetMatch[8] === '+' ? 1 : -1;
      const offHours = Number(isoOffsetMatch[9]);
      const offMinutes = Number(isoOffsetMatch[10]);
      if (offHours > 14 || offMinutes > 59) {
        return {
          valid: false,
          unixSeconds: null,
          isoPreview: '',
          errorCode: 'INVALID_TIMEZONE_OFFSET',
          errorMessage: 'The UTC offset in this timestamp is outside valid bounds.',
          recommendation: 'Use a valid ISO offset such as Z, -05:00, or +01:00.',
        };
      }
      const offsetSeconds = sign * (offHours * 3600 + offMinutes * 60);
      finalUnixSeconds = Math.floor(baseUtcMs / 1000) - offsetSeconds;
    }

    return checkMetaEventAgeConstraints(finalUnixSeconds, referenceNowUnix, actionSource);
  }

  // Case 3: ISO-like YYYY-MM-DD (or YYYY/MM/DD) without timezone offset
  const ymdRe =
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(AM|PM)?)?$/i;
  const ymdMatch = ymdRe.exec(trimmed);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]);
    const day = Number(ymdMatch[3]);
    const hasTime = ymdMatch[4] !== undefined;
    let hour = hasTime ? Number(ymdMatch[4]) : 0;
    const minute = hasTime ? Number(ymdMatch[5]) : 0;
    const second = ymdMatch[6] ? Number(ymdMatch[6]) : 0;
    const meridiem = ymdMatch[7]?.toUpperCase();

    if (meridiem) {
      if (hour < 1 || hour > 12) {
        return {
          valid: false,
          unixSeconds: null,
          isoPreview: '',
          errorCode: 'INVALID_CLOCK_TIME',
          errorMessage: '12-hour AM/PM clock time must have an hour between 1 and 12.',
          recommendation: 'Correct the hour value or use 24-hour format.',
        };
      }
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;
    }

    if (!isValidCalendarDate(year, month, day) || !isValidClockTime(hour, minute, second)) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'INVALID_CALENDAR_DATE',
        errorMessage: 'The event date contains an invalid calendar day or time.',
        recommendation: 'Verify year, month, and day values.',
      };
    }

    if (!timezone.trim()) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'AMBIGUOUS_TIMEZONE',
        errorMessage: 'Select a timezone before converting this date.',
        recommendation: 'Choose the CRM/store timezone in Mapping settings or supply ISO timestamps with explicit UTC offsets (e.g., Z or -05:00).',
      };
    }

    const unixSeconds = wallTimeInTimeZoneToUnixSeconds(
      year,
      month,
      day,
      hour,
      minute,
      second,
      timezone.trim()
    );

    if (unixSeconds === null) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'UNSUPPORTED_TIMEZONE',
        errorMessage: `Selected timezone "${timezone}" is not recognized.`,
        recommendation: 'Select a valid IANA timezone such as UTC, America/New_York, or Europe/London.',
      };
    }

    const dateOnlyWarning = !hasTime
      ? {
          warningCode: 'DATE_ONLY_MIDNIGHT_APPLIED',
          warningMessage: `Date had no time-of-day; interpreted as 00:00:00 in ${timezone.trim()}.`,
          warningRecommendation: 'Include hours and minutes in your CRM export when exact intraday attribution timing matters.',
        }
      : undefined;

    return checkMetaEventAgeConstraints(
      unixSeconds,
      referenceNowUnix,
      actionSource,
      dateOnlyWarning
    );
  }

  // Case 4: Slash or hyphen regional date: MM/DD/YYYY or DD/MM/YYYY [HH:mm[:ss] [AM|PM]]
  const regionalRe =
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i;
  const regionalMatch = regionalRe.exec(trimmed);
  if (regionalMatch) {
    const partA = Number(regionalMatch[1]);
    const partB = Number(regionalMatch[2]);
    const year = Number(regionalMatch[3]);
    const hasTime = regionalMatch[4] !== undefined;
    let hour = hasTime ? Number(regionalMatch[4]) : 0;
    const minute = hasTime ? Number(regionalMatch[5]) : 0;
    const second = regionalMatch[6] ? Number(regionalMatch[6]) : 0;
    const meridiem = regionalMatch[7]?.toUpperCase();

    if (meridiem) {
      if (hour < 1 || hour > 12) {
        return {
          valid: false,
          unixSeconds: null,
          isoPreview: '',
          errorCode: 'INVALID_CLOCK_TIME',
          errorMessage: '12-hour AM/PM clock time must have an hour between 1 and 12.',
          recommendation: 'Correct the hour value or use 24-hour format.',
        };
      }
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;
    }

    let month: number;
    let day: number;

    if (formatPreference === 'MM/DD/YYYY') {
      month = partA;
      day = partB;
    } else if (formatPreference === 'DD/MM/YYYY') {
      day = partA;
      month = partB;
    } else if (formatPreference === 'YYYY-MM-DD') {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'UNRECOGNIZED_DATE_FORMAT',
        errorMessage: 'Date Format is set to YYYY-MM-DD, but this value uses slash/day-month ordering.',
        recommendation: 'Change Date Format to MM/DD/YYYY or DD/MM/YYYY to match your CSV.',
      };
    } else {
      // Auto-detect: ONLY resolve when one part is > 12; refuse to guess when both <= 12!
      if (partA <= 12 && partB <= 12 && partA !== partB) {
        return {
          valid: false,
          unixSeconds: null,
          isoPreview: '',
          errorCode: 'AMBIGUOUS_DATE_FORMAT',
          errorMessage: `Ambiguous date "${trimmed}" could be MM/DD/YYYY or DD/MM/YYYY.`,
          recommendation: 'Select an explicit Date Format (MM/DD/YYYY or DD/MM/YYYY) in Mapping settings so dates are never guessed.',
        };
      }
      if (partA > 12 && partB <= 12) {
        day = partA;
        month = partB;
      } else {
        month = partA;
        day = partB;
      }
    }

    if (!isValidCalendarDate(year, month, day) || !isValidClockTime(hour, minute, second)) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'INVALID_CALENDAR_DATE',
        errorMessage: 'The event date format or calendar day is invalid for the selected date order.',
        recommendation: 'Check whether your CSV uses MM/DD/YYYY or DD/MM/YYYY and verify valid calendar days.',
      };
    }

    if (!timezone.trim()) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'AMBIGUOUS_TIMEZONE',
        errorMessage: 'Select a timezone before converting this date.',
        recommendation: 'Choose the CRM/store timezone in Mapping settings before converting regional dates.',
      };
    }

    const unixSeconds = wallTimeInTimeZoneToUnixSeconds(
      year,
      month,
      day,
      hour,
      minute,
      second,
      timezone.trim()
    );

    if (unixSeconds === null) {
      return {
        valid: false,
        unixSeconds: null,
        isoPreview: '',
        errorCode: 'UNSUPPORTED_TIMEZONE',
        errorMessage: `Selected timezone "${timezone}" is not recognized.`,
        recommendation: 'Select a valid IANA timezone such as UTC, America/New_York, or Europe/London.',
      };
    }

    const dateOnlyWarning = !hasTime
      ? {
          warningCode: 'DATE_ONLY_MIDNIGHT_APPLIED',
          warningMessage: `Date had no time-of-day; interpreted as 00:00:00 in ${timezone.trim()}.`,
          warningRecommendation: 'Include hours and minutes in your CRM export when intraday timing matters.',
        }
      : undefined;

    return checkMetaEventAgeConstraints(
      unixSeconds,
      referenceNowUnix,
      actionSource,
      dateOnlyWarning
    );
  }

  return {
    valid: false,
    unixSeconds: null,
    isoPreview: '',
    errorCode: 'UNRECOGNIZED_DATE_FORMAT',
    errorMessage: 'The event date format is not recognized.',
    recommendation: 'Format timestamps as ISO 8601 (2026-11-27T14:30:00Z), YYYY-MM-DD HH:mm:ss, MM/DD/YYYY, DD/MM/YYYY, or 10-digit Unix seconds.',
  };
}
