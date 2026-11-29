import Papa from 'papaparse';
import {
  describeRejectedBinaryFormat,
  inspectFileLeadingBytes,
  readBlobAsArrayBuffer,
} from './byteGuard';
import { META_SPEC_REFERENCE } from './metaSpec';
import type { CsvStructuralIssue, ParsedDataset } from './types';

export class FilePreflightError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'FilePreflightError';
    this.code = code;
  }
}

function detectDelimiterFromHeaderLine(text: string, fileName: string): ',' | '\t' {
  // Inspect first non-empty line outside quotes
  let inQuotes = false;
  let commaCount = 0;
  let tabCount = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ',') commaCount++;
      if (ch === '\t') tabCount++;
      if (ch === '\n' || ch === '\r') break;
    }
  }

  if (tabCount > commaCount) {
    return '\t';
  }
  if (commaCount > 0) {
    return ',';
  }
  if (fileName.toLowerCase().endsWith('.tsv')) {
    return '\t';
  }
  return ',';
}

export interface ParseDelimitedOptions {
  fileName: string;
  fileSizeBytes: number;
  hasUtf8Bom: boolean;
  isSampleDataset?: boolean;
  datasetId?: string;
}

export function parseDelimitedText(
  rawText: string,
  options: ParseDelimitedOptions
): ParsedDataset {
  const strippedText = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;

  if (strippedText.trim().length === 0) {
    throw new FilePreflightError(
      'EMPTY_FILE',
      'This file is empty. Upload a CSV or TSV file with a header row and at least one conversion record.'
    );
  }

  const delimiter = detectDelimiterFromHeaderLine(strippedText, options.fileName);

  const parsed = Papa.parse<string[]>(strippedText, {
    delimiter,
    header: false,
    dynamicTyping: false,
    skipEmptyLines: false,
  });

  const structuralIssues: CsvStructuralIssue[] = [];

  for (const err of parsed.errors) {
    if (err.type === 'Quotes') {
      const zeroBasedRow = typeof err.row === 'number' ? err.row : 0;
      structuralIssues.push({
        severity: 'error',
        code: `CSV_${err.code}`,
        message: `Malformed CSV quoting near source line ${zeroBasedRow + 1}: ${err.message}. Check unescaped double quotes in that record.`,
        rowNumber: zeroBasedRow === 0 ? 0 : zeroBasedRow,
      });
    }
  }

  const allMatrixRows = parsed.data;
  if (allMatrixRows.length === 0) {
    throw new FilePreflightError(
      'EMPTY_FILE',
      'No tabular rows could be parsed from this file.'
    );
  }

  const rawHeaderRow = allMatrixRows[0].map((cell) => cell ?? '');
  const isCompletelyBlankHeader = rawHeaderRow.every((h) => h.trim() === '');
  if (isCompletelyBlankHeader) {
    throw new FilePreflightError(
      'MISSING_HEADERS',
      'The first row of the file contains no column names. Put your column headers on line 1.'
    );
  }

  const rawHeaders = rawHeaderRow.map((h) => h.trim());
  const seenCounts = new Map<string, number>();
  const duplicateNames = new Set<string>();
  const headers: string[] = [];

  rawHeaders.forEach((rawName, idx) => {
    const colIndex = idx + 1;
    if (!rawName) {
      const generated = `__empty_column_${colIndex}`;
      headers.push(generated);
      structuralIssues.push({
        severity: 'warning',
        code: 'EMPTY_HEADER',
        message: `Column ${colIndex} has an empty header name. Give every column a clear header if you intend to map it.`,
        rowNumber: 0,
        columnIndex: colIndex,
      });
      return;
    }

    const lower = rawName.toLowerCase();
    const prev = seenCounts.get(lower) ?? 0;
    seenCounts.set(lower, prev + 1);
    if (prev > 0) {
      duplicateNames.add(rawName);
      const disambiguated = `${rawName} (${prev + 1})`;
      headers.push(disambiguated);
      structuralIssues.push({
        severity: 'warning',
        code: 'DUPLICATE_HEADER',
        message: `Duplicate column header "${rawName}" found at column ${colIndex}. Renamed to "${disambiguated}" so you can distinguish both columns safely.`,
        rowNumber: 0,
        columnIndex: colIndex,
      });
    } else {
      headers.push(rawName);
    }
  });

  const rows: Array<Record<string, string>> = [];
  const rowLineNumbers: number[] = [];
  const expectedWidth = headers.length;

  for (let matrixIdx = 1; matrixIdx < allMatrixRows.length; matrixIdx++) {
    const cells = allMatrixRows[matrixIdx];
    // Skip trailing or blank lines where every cell is empty whitespace
    if (!cells || (cells.length === 1 && cells[0].trim() === '') || cells.every((c) => (c ?? '').trim() === '')) {
      continue;
    }

    if (rows.length >= META_SPEC_REFERENCE.maxRowsAllowed) {
      throw new FilePreflightError(
        'MAX_ROWS_EXCEEDED',
        `This file exceeds the ${META_SPEC_REFERENCE.maxRowsAllowed.toLocaleString()}-row browser limit. Split your export into smaller batches.`
      );
    }

    const dataRowNumber = rows.length + 1;
    const sourceLineNumber = matrixIdx + 1;

    if (cells.length !== expectedWidth) {
      structuralIssues.push({
        severity: 'error',
        code: 'INCONSISTENT_COLUMN_COUNT',
        message: `Row ${dataRowNumber} (line ${sourceLineNumber}) has ${cells.length} column${cells.length === 1 ? '' : 's'}, expected ${expectedWidth}. Check for unquoted commas or extra delimiters.`,
        rowNumber: dataRowNumber,
      });
    }

    const record: Record<string, string> = {};
    for (let c = 0; c < expectedWidth; c++) {
      // Preserve exact string including leading zeros and internal spacing; normalizer trims per-field
      record[headers[c]] = cells[c] ?? '';
    }

    rows.push(record);
    rowLineNumbers.push(sourceLineNumber);
  }

  if (rows.length === 0) {
    throw new FilePreflightError(
      'HEADER_ONLY_FILE',
      'This file contains column headers but zero data rows. Add at least one conversion row to continue.'
    );
  }

  return {
    id:
      options.datasetId ??
      `ds_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    fileName: options.fileName,
    fileSizeBytes: options.fileSizeBytes,
    delimiter,
    detectedFormat: delimiter === '\t' ? 'TSV' : 'CSV',
    encoding: options.hasUtf8Bom || rawText.startsWith('\uFEFF') ? 'UTF-8 with BOM' : 'UTF-8',
    headers,
    rawHeaders,
    rows,
    rowLineNumbers,
    structuralIssues,
    isSampleDataset: Boolean(options.isSampleDataset),
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedDataset> {
  if (file.size === 0) {
    throw new FilePreflightError(
      'EMPTY_FILE',
      'The selected file is 0 bytes. Choose a non-empty CSV or TSV export.'
    );
  }

  if (file.size > META_SPEC_REFERENCE.maxFileSizeBytes) {
    const maxMb = Math.round(META_SPEC_REFERENCE.maxFileSizeBytes / (1024 * 1024));
    throw new FilePreflightError(
      'FILE_TOO_LARGE',
      `File size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the ${maxMb} MB browser limit. Split the export into smaller files.`
    );
  }

  const byteCheck = await inspectFileLeadingBytes(file);
  if (byteCheck.isBinaryOrUtf16) {
    throw new FilePreflightError(
      `UNSUPPORTED_ENCODING_${byteCheck.detectedFormat.toUpperCase()}`,
      describeRejectedBinaryFormat(byteCheck.detectedFormat)
    );
  }

  const buffer = await readBlobAsArrayBuffer(file);
  let decodedText: string;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decodedText = decoder.decode(buffer);
  } catch {
    throw new FilePreflightError(
      'INVALID_UTF8',
      'This file contains non-UTF-8 byte sequences (such as Windows-1252 or Latin-1). Re-save the file encoded as UTF-8 CSV or TSV.'
    );
  }

  return parseDelimitedText(decodedText, {
    fileName: file.name,
    fileSizeBytes: file.size,
    hasUtf8Bom: byteCheck.hasUtf8Bom,
    isSampleDataset: false,
  });
}
