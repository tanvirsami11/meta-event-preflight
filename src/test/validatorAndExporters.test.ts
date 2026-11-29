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
import { NON_WEB_ACTION_SOURCES, type NonWebActionSource } from '../engine/metaSpec';
import { parseEventTimestamp } from '../engine/timestampParser';
import { validateDataset } from '../engine/validator';

describe('Timestamp Conversion, Event Validation & Export Structure', () => {
  const FIXED_NOW = 1_764_360_000; // 2025-11-28T20:00:00Z

  it('distinguishes Unix seconds vs milliseconds, ambiguous timezones, ambiguous slash dates, and future dates', () => {
    // 10-digit Unix seconds within 7 days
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

    // Ambiguous slash date 11/10/2025 (both <= 12) rejected in auto mode, accepted within 7 days when DD/MM/YYYY selected (24 Nov -> 11/24 unambiguous, or 25/11/2025 vs 11/12? Let's test 11/12/2025 with FIXED_NOW = 2025-11-15T12:00:00Z!)
    const midNovNow = Math.floor(Date.UTC(2025, 10, 15, 12, 0, 0) / 1000); // 2025-11-15T12:00:00Z
    const ambigSlash = parseEventTimestamp('11/12/2025 10:00:00', 'auto', 'UTC', midNovNow);
    expect(ambigSlash.valid).toBe(false);
    expect(ambigSlash.errorCode).toBe('AMBIGUOUS_DATE_FORMAT');

    const explicitUsRecent = parseEventTimestamp(
      '11/12/2025 10:00:00',
      'MM/DD/YYYY',
      'UTC',
      midNovNow
    );
    expect(explicitUsRecent.valid).toBe(true);
    expect(explicitUsRecent.unixSeconds).toBe(Math.floor(Date.UTC(2025, 10, 12, 10, 0, 0) / 1000));

    // Future event -> blocking error
    const futureTs = parseEventTimestamp(String(FIXED_NOW + 7200), 'auto', 'UTC', FIXED_NOW);
    expect(futureTs.valid).toBe(false);
    expect(futureTs.errorCode).toBe('EVENT_TIME_IN_FUTURE');
  });

  it('enforces exact 7-day boundary: <= 7 days is valid, > 7 days is a blocking error across every supported action_source', () => {
    const withinSevenDays = FIXED_NOW - 3 * 86_400;
    const exactSevenDayBoundary = FIXED_NOW - 7 * 86_400; // Exactly 604,800s ago
    const oneSecondPastSevenDays = FIXED_NOW - (7 * 86_400 + 1); // 604,801s ago

    for (const source of NON_WEB_ACTION_SOURCES) {
      const withinRes = parseEventTimestamp(
        String(withinSevenDays),
        'auto',
        'UTC',
        FIXED_NOW,
        source
      );
      expect(withinRes.valid, `within 7d for ${source}`).toBe(true);
      expect(withinRes.errorCode).toBeUndefined();

      const boundaryRes = parseEventTimestamp(
        String(exactSevenDayBoundary),
        'auto',
        'UTC',
        FIXED_NOW,
        source
      );
      expect(boundaryRes.valid, `exact 7d boundary for ${source}`).toBe(true);
      expect(boundaryRes.unixSeconds).toBe(exactSevenDayBoundary);
      expect(boundaryRes.errorCode).toBeUndefined();

      const pastBoundaryRes = parseEventTimestamp(
        String(oneSecondPastSevenDays),
        'auto',
        'UTC',
        FIXED_NOW,
        source
      );
      expect(pastBoundaryRes.valid, `>7d blocking error for ${source}`).toBe(false);
      expect(pastBoundaryRes.unixSeconds).toBeNull();
      expect(pastBoundaryRes.errorCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');
    }
  });

  it('scopes 62-day offline timing context strictly to physical_store (between 7–62d and >62d) and never shows 62-day text for any other action_source', () => {
    const twentyDaysAgo = FIXED_NOW - 20 * 86_400; // Between 7 and 62 days
    const exactSixtyTwoDays = FIXED_NOW - 62 * 86_400; // Still > 7 days, at 62-day mark
    const seventyFiveDaysAgo = FIXED_NOW - 75 * 86_400; // Older than 62 days

    // 1. physical_store between 7 and 62 days: blocking error + separate physical_store 62-day context
    const store20d = parseEventTimestamp(
      String(twentyDaysAgo),
      'auto',
      'UTC',
      FIXED_NOW,
      'physical_store'
    );
    expect(store20d.valid).toBe(false);
    expect(store20d.errorCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');
    expect(store20d.errorMessage).toMatch(/7-day Conversions API/i);
    expect(store20d.errorMessage).toMatch(/reject the entire request batch/i);
    expect(store20d.recommendation).toMatch(/62-day window for physical_store/i);
    expect(store20d.recommendation).toMatch(/not a blanket override/i);

    const store62dBoundary = parseEventTimestamp(
      String(exactSixtyTwoDays),
      'auto',
      'UTC',
      FIXED_NOW,
      'physical_store'
    );
    expect(store62dBoundary.valid).toBe(false);
    expect(store62dBoundary.errorCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');

    // 2. physical_store older than 62 days: blocking error noting both 7-day CAPI limit and >62-day store guidance
    const store75d = parseEventTimestamp(
      String(seventyFiveDaysAgo),
      'auto',
      'UTC',
      FIXED_NOW,
      'physical_store'
    );
    expect(store75d.valid).toBe(false);
    expect(store75d.errorCode).toBe('PHYSICAL_STORE_OLDER_THAN_62_DAYS');
    expect(store75d.errorMessage).toMatch(/7-day Conversions API request rejection limit/i);
    expect(store75d.errorMessage).toMatch(/62-day physical_store/i);

    // 3. Non-physical_store action sources (between 7–62d AND >62d): blocking error, ZERO mention of 62 days!
    const nonStoreSources: NonWebActionSource[] = NON_WEB_ACTION_SOURCES.filter(
      (s) => s !== 'physical_store'
    );

    for (const source of nonStoreSources) {
      const nonStore20d = parseEventTimestamp(
        String(twentyDaysAgo),
        'auto',
        'UTC',
        FIXED_NOW,
        source
      );
      expect(nonStore20d.valid).toBe(false);
      expect(nonStore20d.errorCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');
      expect(`${nonStore20d.errorCode} ${nonStore20d.errorMessage} ${nonStore20d.recommendation}`).not.toContain(
        '62'
      );

      const nonStore75d = parseEventTimestamp(
        String(seventyFiveDaysAgo),
        'auto',
        'UTC',
        FIXED_NOW,
        source
      );
      expect(nonStore75d.valid).toBe(false);
      expect(nonStore75d.errorCode).toBe('EVENT_TIME_OLDER_THAN_7_DAYS');
      expect(`${nonStore75d.errorCode} ${nonStore75d.errorMessage} ${nonStore75d.recommendation}`).not.toContain(
        '62'
      );
      expect(nonStore75d.recommendation).toMatch(/does not guarantee Meta acceptance or attribution/i);
    }
  });

  it('excludes all >7-day events across every action_source from valid CAPI JSON and reports them accurately in excluded exports', async () => {
    const withinTs = FIXED_NOW - 2 * 86_400;
    const boundaryTs = FIXED_NOW - 7 * 86_400;
    const stale15dTs = FIXED_NOW - 15 * 86_400;
    const stale80dTs = FIXED_NOW - 80 * 86_400;

    const lines = ['event_id,event_name,action_source,event_time,email,value,currency'];
    // 2 valid rows (within 7 days + exact 7-day boundary)
    lines.push(`evt_ok_recent,Purchase,email,${withinTs},ok1@crm.example,80.00,USD`);
    lines.push(`evt_ok_boundary,Purchase,physical_store,${boundaryTs},ok2@crm.example,120.00,USD`);

    // 8 stale rows (15 days old) across every supported non-web action_source
    NON_WEB_ACTION_SOURCES.forEach((src) => {
      lines.push(`evt_15d_${src},Purchase,${src},${stale15dTs},u15_${src}@crm.example,50.00,USD`);
    });

    // 2 very old rows (80 days old): physical_store vs phone_call
    lines.push(
      `evt_80d_store,Purchase,physical_store,${stale80dTs},u80_store@crm.example,95.00,USD`
    );
    lines.push(
      `evt_80d_phone,Purchase,phone_call,${stale80dTs},u80_phone@crm.example,95.00,USD`
    );

    const csv = lines.join('\n');
    const ds = parseDelimitedText(csv, {
      fileName: 'freshness-matrix.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });
    const suggestions = suggestColumnMappings(ds);
    const config = createInitialPreflightConfig(ds, suggestions);
    config.referenceNowUnix = FIXED_NOW;

    const report = await validateDataset(ds, config, suggestions);

    // Only the 2 <=7-day rows are valid; all 10 >7-day rows are blocking errors & excluded!
    expect(report.summary.totalRows).toBe(12);
    expect(report.summary.validRows).toBe(2);
    expect(report.summary.errorRows).toBe(10);
    expect(report.summary.excludedRows).toBe(10);

    const parsedPayload = JSON.parse(serializeCapiPayloadJson(report));
    expect(parsedPayload.data).toHaveLength(2);
    expect(parsedPayload.data.map((e: { event_id: string }) => e.event_id)).toEqual([
      'evt_ok_recent',
      'evt_ok_boundary',
    ]);

    // Verify excluded-record CSV & validation JSON report include all 10 excluded stale rows with accurate action_source-scoped messages
    const excludedCsv = serializeExcludedRowsCsv(ds, config, report);
    const parsedExcluded = Papa.parse<Record<string, string>>(excludedCsv, { header: true });
    expect(parsedExcluded.data).toHaveLength(10);

    const store15Row = parsedExcluded.data.find((r) =>
      r.error_codes.includes('EVENT_TIME_OLDER_THAN_7_DAYS') &&
      r.recommended_fixes.includes('62-day window for physical_store')
    );
    expect(store15Row).toBeDefined();

    const store80Row = parsedExcluded.data.find((r) =>
      r.error_codes.includes('PHYSICAL_STORE_OLDER_THAN_62_DAYS')
    );
    expect(store80Row).toBeDefined();

    // None of the non-physical_store excluded rows should mention "62"
    const nonStoreExcludedRows = parsedExcluded.data.filter(
      (r) => r['action_source [masked]'] !== 'physical_store'
    );
    expect(nonStoreExcludedRows).toHaveLength(8);
    for (const r of nonStoreExcludedRows) {
      expect(`${r.error_codes} ${r.diagnostic_explanations} ${r.recommended_fixes}`).not.toContain(
        '62'
      );
    }

    const reportJson = JSON.parse(serializeValidationReportJson(report));
    expect(reportJson.row_diagnostics).toHaveLength(10);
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
