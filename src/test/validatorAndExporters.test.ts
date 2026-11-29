import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { createInitialPreflightConfig, suggestColumnMappings } from '../engine/columnMapper';
import { parseDelimitedText } from '../engine/csvParser';
import {
  serializeCapiPayloadJson,
  serializeExcludedRowsCsv,
  serializeValidationReportCsv,
  serializeValidationReportJson,
} from '../engine/exporters';
import { NON_WEB_ACTION_SOURCES } from '../engine/metaSpec';
import { parseEventTimestamp } from '../engine/timestampParser';
import { validateDataset } from '../engine/validator';

describe('Timestamp Conversion, Event Validation & Export Structure', () => {
  const FIXED_NOW = 1_764_360_000; // 2025-11-28T20:00:00Z

  it('distinguishes Unix seconds vs milliseconds, ambiguous timezones, ambiguous slash dates, future dates, and >7-day warnings', () => {
    // 10-digit Unix seconds
    const okUnix = parseEventTimestamp('1764350000', 'auto', '', FIXED_NOW);
    expect(okUnix.valid).toBe(true);
    expect(okUnix.unixSeconds).toBe(1764350000);

    // 13-digit milliseconds rejected in auto mode, converted when UNIX_MILLISECONDS selected
    const msRejected = parseEventTimestamp('1764350000000', 'auto', '', FIXED_NOW);
    expect(msRejected.valid).toBe(false);
    expect(msRejected.errorCode).toBe('TIMESTAMP_IN_MILLISECONDS');

    const msConverted = parseEventTimestamp('1764350000000', 'UNIX_MILLISECONDS', '', FIXED_NOW);
    expect(msConverted.valid).toBe(true);
    expect(msConverted.unixSeconds).toBe(1764350000);

    // ISO with explicit offset requires no timezone dropdown
    const isoOffset = parseEventTimestamp('2025-11-28T10:00:00-05:00', 'auto', '', FIXED_NOW);
    expect(isoOffset.valid).toBe(true);
    expect(isoOffset.unixSeconds).toBe(1_764_342_000);

    // ISO without offset requires explicit timezone selection — never guessed!
    const noTz = parseEventTimestamp('2025-11-28 10:00:00', 'auto', '', FIXED_NOW);
    expect(noTz.valid).toBe(false);
    expect(noTz.errorCode).toBe('AMBIGUOUS_TIMEZONE');

    const withNyTz = parseEventTimestamp(
      '2025-11-28 10:00:00',
      'auto',
      'America/New_York',
      FIXED_NOW
    );
    expect(withNyTz.valid).toBe(true);
    expect(withNyTz.unixSeconds).toBe(1_764_342_000);

    // Ambiguous slash date 03/04/2025 rejected in auto mode
    const ambigSlash = parseEventTimestamp('03/04/2025 12:00:00', 'auto', 'UTC', FIXED_NOW);
    expect(ambigSlash.valid).toBe(false);
    expect(ambigSlash.errorCode).toBe('AMBIGUOUS_DATE_FORMAT');

    // Resolved when explicit MM/DD/YYYY is selected (old > 62 days -> warning, still structurally valid Unix seconds)
    const explicitUs = parseEventTimestamp('03/04/2025 12:00:00', 'MM/DD/YYYY', 'UTC', FIXED_NOW);
    expect(explicitUs.valid).toBe(true);
    expect(explicitUs.warningCode).toBe('EVENT_TIME_OLDER_THAN_62_DAYS');

    // 10 days old -> 7-day CAPI freshness warning
    const tenDaysOld = FIXED_NOW - 10 * 86_400;
    const stale7d = parseEventTimestamp(String(tenDaysOld), 'auto', 'UTC', FIXED_NOW);
    expect(stale7d.valid).toBe(true);
    expect(stale7d.warningCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');

    // Future event -> blocking error
    const futureTs = parseEventTimestamp(String(FIXED_NOW + 7200), 'auto', 'UTC', FIXED_NOW);
    expect(futureTs.valid).toBe(false);
    expect(futureTs.errorCode).toBe('EVENT_TIME_IN_FUTURE');
  });

  it('supports all 8 non-web action_source values and blocks website or unknown action_sources', async () => {
    const lines = ['event_id,event_name,action_source,event_time,email,value,currency'];
    NON_WEB_ACTION_SOURCES.forEach((src, i) => {
      lines.push(
        `evt_${i},Purchase,${src},${FIXED_NOW - 1000},buyer${i}@store.example,50.00,USD`
      );
    });
    lines.push(`evt_web,Purchase,website,${FIXED_NOW - 1000},web@store.example,50.00,USD`);
    lines.push(`evt_bad,Purchase,fax_machine,${FIXED_NOW - 1000},fax@store.example,50.00,USD`);

    const csv = lines.join('\n');
    const ds = parseDelimitedText(csv, {
      fileName: 'sources.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });
    const suggestions = suggestColumnMappings(ds);
    const config = createInitialPreflightConfig(ds, suggestions);
    config.referenceNowUnix = FIXED_NOW;

    const report = await validateDataset(ds, config, suggestions);
    expect(report.summary.validRows).toBe(NON_WEB_ACTION_SOURCES.length);
    expect(report.summary.errorRows).toBe(2);

    const webRow = report.rows[NON_WEB_ACTION_SOURCES.length];
    expect(webRow.diagnostics[0].code).toBe('WEBSITE_ACTION_SOURCE_OUT_OF_SCOPE');

    const badRow = report.rows[NON_WEB_ACTION_SOURCES.length + 1];
    expect(badRow.diagnostics[0].code).toBe('INVALID_ACTION_SOURCE');
  });

  it('enforces Purchase value/currency rules, detects duplicate event_ids, omits excluded rows from CAPI JSON, and masks PII in reports', async () => {
    const canaryEmail = 'canary.secret.person@vault.example';
    const canaryPhone = '+15550198877';

    const csv = [
      'event_id,event_name,action_source,event_time,email,phone,lead_id,value,currency,content_ids,num_items',
      // Row 1: Valid Purchase
      `ord_100,Purchase,physical_store,${FIXED_NOW - 1800},valid.buyer@shop.example,+15550112233,,129.95,usd,"SKU-1;SKU-2",2`,
      // Row 2: Duplicate event_id ord_100 -> excluded under exclude_subsequent
      `ord_100,Purchase,physical_store,${FIXED_NOW - 1800},valid.buyer@shop.example,+15550112233,,129.95,USD,"SKU-1",1`,
      // Row 3: Valid Lead with non-hashable lead_id and no value/currency (optional for Lead)
      `lead_200,Lead,phone_call,${FIXED_NOW - 900},lead.user@shop.example,,998877665544332,,,,`,
      // Row 4: Invalid Purchase (bad value, bad currency) with canary PII to test report redaction
      `ord_bad,Purchase,physical_store,${FIXED_NOW - 600},${canaryEmail},${canaryPhone},,FREE,DOLLARS,,`,
    ].join('\n');

    const ds = parseDelimitedText(csv, {
      fileName: 'preflight-check.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });
    const suggestions = suggestColumnMappings(ds);
    const config = createInitialPreflightConfig(ds, suggestions);
    config.referenceNowUnix = FIXED_NOW;

    const report = await validateDataset(ds, config, suggestions);

    expect(report.summary.totalRows).toBe(4);
    expect(report.summary.validRows).toBe(2); // Row 1 + Row 3
    expect(report.summary.duplicateRows).toBe(2); // Row 1 (primary) + Row 2 (duplicate_excluded)
    expect(report.summary.excludedRows).toBe(2); // Row 2 + Row 4

    // Round-trip parse exported CAPI JSON
    const jsonText = serializeCapiPayloadJson(report);
    const parsedJson = JSON.parse(jsonText);
    expect(Object.keys(parsedJson)).toEqual(['data']);
    expect(parsedJson.data).toHaveLength(2);

    const firstEvent = parsedJson.data[0];
    expect(firstEvent.event_name).toBe('Purchase');
    expect(firstEvent.event_time).toBe(FIXED_NOW - 1800);
    expect(firstEvent.action_source).toBe('physical_store');
    expect(firstEvent.event_id).toBe('ord_100');
    expect(Array.isArray(firstEvent.user_data.em)).toBe(true);
    expect(firstEvent.user_data.em[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(firstEvent.custom_data).toEqual({
      value: 129.95,
      currency: 'USD',
      content_ids: ['SKU-1', 'SKU-2'],
      num_items: 2,
    });

    const secondEvent = parsedJson.data[1];
    expect(secondEvent.event_name).toBe('Lead');
    expect(secondEvent.user_data.lead_id).toBe('998877665544332'); // Unhashed!
    expect(secondEvent.custom_data).toBeUndefined(); // Optional custom_data omitted cleanly!

    // Verify Excluded Rows CSV & Validation Reports contain ZERO raw canary PII
    const excludedCsv = serializeExcludedRowsCsv(ds, config, report);
    const reportCsv = serializeValidationReportCsv(report);
    const reportJson = serializeValidationReportJson(report);

    for (const exportedText of [jsonText, excludedCsv, reportCsv, reportJson]) {
      expect(exportedText).not.toContain(canaryEmail);
      expect(exportedText).not.toContain('canary.secret.person');
      expect(exportedText).not.toContain(canaryPhone);
      expect(exportedText).not.toContain('5550198877');
    }

    const reparsedExcluded = Papa.parse<string[]>(excludedCsv, { header: false });
    expect(reparsedExcluded.data.length).toBe(3); // Header + 2 excluded rows (Row 2 & Row 4)
  });
});
