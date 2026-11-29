import { describe, expect, it } from 'vitest';
import { inspectFileLeadingBytes } from '../engine/byteGuard';
import {
  FilePreflightError,
  parseDelimitedText,
  parseUploadedFile,
} from '../engine/csvParser';
import { suggestColumnMappings, createInitialPreflightConfig } from '../engine/columnMapper';
import { validateDataset } from '../engine/validator';

describe('File Processing & Byte-Level Guards', () => {
  it('parses standard UTF-8 CSV and preserves leading zeros, quoted commas, quoted newlines, and Unicode', async () => {
    const csv = [
      'event_id,event_name,action_source,event_time,email,zip_code,content_name',
      '"evt_001","Purchase","physical_store","2026-11-28T10:00:00Z","zoe@alpine.example","02138","Kit, Deluxe\nEdition — Zoë Müller"',
      '"evt_002","Lead","phone_call","2026-11-28T11:30:00Z","jose@solaris.example","00501","東京オフィス相談"',
    ].join('\r\n');

    const file = new File([new TextEncoder().encode(csv)], 'crm-utf8.csv', {
      type: 'text/csv',
    });

    const parsed = await parseUploadedFile(file);
    expect(parsed.detectedFormat).toBe('CSV');
    expect(parsed.encoding).toBe('UTF-8');
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].zip_code).toBe('02138');
    expect(parsed.rows[1].zip_code).toBe('00501');
    expect(parsed.rows[0].content_name).toBe('Kit, Deluxe\nEdition — Zoë Müller');
    expect(parsed.rows[1].content_name).toBe('東京オフィス相談');
    expect(parsed.structuralIssues).toHaveLength(0);
  });

  it('parses TSV files accurately', async () => {
    const tsv = [
      'event_id\tevent_name\taction_source\tevent_time\temail',
      'evt_tsv_1\tLead\tchat\t2026-11-28T08:15:00Z\talex@harbor.example',
    ].join('\n');

    const file = new File([new TextEncoder().encode(tsv)], 'export.tsv', {
      type: 'text/tab-separated-values',
    });

    const parsed = await parseUploadedFile(file);
    expect(parsed.detectedFormat).toBe('TSV');
    expect(parsed.delimiter).toBe('\t');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].event_id).toBe('evt_tsv_1');
  });

  it('detects and strips UTF-8 BOM cleanly while recording UTF-8 with BOM encoding', async () => {
    const body = new TextEncoder().encode(
      'event_id,event_time,email\nevt_bom_1,2026-11-28T12:00:00Z,bom@test.example\n'
    );
    const withBom = new Uint8Array(3 + body.length);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(body, 3);

    const file = new File([withBom], 'bom-export.csv', { type: 'text/csv' });
    const byteInfo = await inspectFileLeadingBytes(file);
    expect(byteInfo.hasUtf8Bom).toBe(true);
    expect(byteInfo.isBinaryOrUtf16).toBe(false);

    const parsed = await parseUploadedFile(file);
    expect(parsed.encoding).toBe('UTF-8 with BOM');
    expect(parsed.headers[0]).toBe('event_id');
  });

  it('rejects UTF-16LE and UTF-16BE files at byte level before text decoding', async () => {
    const utf16Le = new File([new Uint8Array([0xff, 0xfe, 0x65, 0x00])], 'utf16le.csv');
    const utf16Be = new File([new Uint8Array([0xfe, 0xff, 0x00, 0x65])], 'utf16be.csv');

    await expect(parseUploadedFile(utf16Le)).rejects.toThrow(/UTF-16/i);
    await expect(parseUploadedFile(utf16Be)).rejects.toThrow(/UTF-16/i);
  });

  it('rejects binary XLSX/ZIP, Avro, NUL bytes, and invalid non-UTF-8 byte sequences', async () => {
    const xlsxZip = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], 'sheet.xlsx');
    const avroFile = new File([new Uint8Array([0x4f, 0x62, 0x6a, 0x01, 0x02])], 'events.avro');
    const nulBinary = new File([new Uint8Array([0x61, 0x2c, 0x00, 0x62])], 'corrupt.csv');
    const invalidUtf8 = new File([new Uint8Array([0x61, 0x2c, 0xff, 0xfe, 0x62])], 'latin1.csv');

    await expect(parseUploadedFile(xlsxZip)).rejects.toThrow(/Excel|ZIP/i);
    await expect(parseUploadedFile(avroFile)).rejects.toThrow(/Avro/i);
    await expect(parseUploadedFile(nulBinary)).rejects.toThrow(/binary|NUL/i);
    await expect(parseUploadedFile(invalidUtf8)).rejects.toThrow(/UTF-8/i);
  });

  it('rejects empty files and header-only files with clear messages', async () => {
    const emptyFile = new File([], 'empty.csv');
    await expect(parseUploadedFile(emptyFile)).rejects.toThrow(FilePreflightError);

    expect(() =>
      parseDelimitedText('event_id,email\n   \n', {
        fileName: 'headers-only.csv',
        fileSizeBytes: 20,
        hasUtf8Bom: false,
      })
    ).toThrow(/zero data rows/i);
  });

  it('detects duplicate headers, empty headers, inconsistent column widths, and malformed quotes', () => {
    const messyCsv = [
      'email,email,,event_time',
      'a@one.example,b@one.example,extra,2026-11-28T10:00:00Z,unexpected_5th_col',
      '"unterminated_quote@two.example,b@two.example,,2026-11-28T11:00:00Z',
    ].join('\n');

    const parsed = parseDelimitedText(messyCsv, {
      fileName: 'messy.csv',
      fileSizeBytes: messyCsv.length,
      hasUtf8Bom: false,
    });

    expect(parsed.headers).toEqual(['email', 'email (2)', '__empty_column_3', 'event_time']);
    const codes = parsed.structuralIssues.map((i) => i.code);
    expect(codes).toContain('DUPLICATE_HEADER');
    expect(codes).toContain('EMPTY_HEADER');
    expect(codes).toContain('INCONSISTENT_COLUMN_COUNT');
    expect(codes.some((c) => c.startsWith('CSV_'))).toBe(true);
  });

  it('processes a large 2,600-row synthetic batch deterministically', async () => {
    const rows: string[] = [
      'event_id,event_name,action_source,event_time,email,phone,value,currency',
    ];
    const fixedNow = 1_764_360_000; // 2025-11-28T20:00:00Z
    for (let i = 1; i <= 2600; i++) {
      rows.push(
        `evt_bulk_${i},Purchase,physical_store,${fixedNow - 3600},user${i}@batch.example,+155501${String(
          i % 10000
        ).padStart(4, '0')},99.50,USD`
      );
    }

    const csvText = rows.join('\n');
    const dataset = parseDelimitedText(csvText, {
      fileName: 'bulk-2600.csv',
      fileSizeBytes: csvText.length,
      hasUtf8Bom: false,
    });

    expect(dataset.rows).toHaveLength(2600);
    const suggestions = suggestColumnMappings(dataset);
    const config = createInitialPreflightConfig(dataset, suggestions);
    config.referenceNowUnix = fixedNow;

    const report = await validateDataset(dataset, config, suggestions);
    expect(report.summary.totalRows).toBe(2600);
    expect(report.summary.validRows).toBe(2600);
    expect(report.payload.data).toHaveLength(2600);
  });
});
