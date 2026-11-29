import { META_SPEC_REFERENCE } from './metaSpec';
import type { ByteInspectionResult } from './types';

export function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read binary buffer from file.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function inspectFileLeadingBytes(
  file: Blob,
  maxBytes = 8192
): Promise<ByteInspectionResult> {
  const slice = file.slice(0, maxBytes);
  const buffer = await readBlobAsArrayBuffer(slice);
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return { isBinaryOrUtf16: true, hasUtf8Bom: false, detectedFormat: 'utf16le' };
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return { isBinaryOrUtf16: true, hasUtf8Bom: false, detectedFormat: 'utf16be' };
    }
  }

  if (bytes.length >= 4) {
    const isPkZip =
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    if (isPkZip) {
      return { isBinaryOrUtf16: true, hasUtf8Bom: false, detectedFormat: 'zip-xlsx' };
    }

    const isAvro =
      bytes[0] === 0x4f &&
      bytes[1] === 0x62 &&
      bytes[2] === 0x6a &&
      bytes[3] === 0x01;
    if (isAvro) {
      return { isBinaryOrUtf16: true, hasUtf8Bom: false, detectedFormat: 'avro' };
    }
  }

  const hasUtf8Bom =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf;

  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0x00) {
      return { isBinaryOrUtf16: true, hasUtf8Bom: false, detectedFormat: 'binary-nul' };
    }
  }

  return {
    isBinaryOrUtf16: false,
    hasUtf8Bom,
    detectedFormat: hasUtf8Bom ? 'utf8-bom' : 'utf8',
  };
}

export function describeRejectedBinaryFormat(format: ByteInspectionResult['detectedFormat']): string {
  switch (format) {
    case 'utf16le':
    case 'utf16be':
      return `Unsupported UTF-16 file encoding (${format.toUpperCase()}). Please re-save your spreadsheet or CRM export as UTF-8 CSV (.csv) or TSV (.tsv).`;
    case 'zip-xlsx':
      return 'This file appears to be an Excel workbook (.xlsx) or ZIP archive. Export the sheet as a UTF-8 CSV or TSV file first.';
    case 'avro':
      return 'Binary Avro data files are not supported. Export your records as UTF-8 CSV or TSV.';
    case 'binary-nul':
      return 'Unsupported binary content or NUL bytes detected. Please upload a plain-text UTF-8 CSV or TSV file.';
    default:
      return `Unsupported file encoding (${format}). Please upload a UTF-8 CSV or TSV file up to ${Math.round(
        META_SPEC_REFERENCE.maxFileSizeBytes / (1024 * 1024)
      )} MB.`;
  }
}
