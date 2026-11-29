import type { MetaFieldKey, NonWebActionSource } from './metaSpec';

export type DetectedEncodingFormat =
  | 'utf8'
  | 'utf8-bom'
  | 'utf16le'
  | 'utf16be'
  | 'zip-xlsx'
  | 'avro'
  | 'binary-nul';

export interface ByteInspectionResult {
  isBinaryOrUtf16: boolean;
  hasUtf8Bom: boolean;
  detectedFormat: DetectedEncodingFormat;
}

export interface CsvStructuralIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  rowNumber?: number; // 1-based data row or 0 for header row
  columnIndex?: number; // 1-based column index
}

export interface ParsedDataset {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  delimiter: ',' | '\t';
  detectedFormat: 'CSV' | 'TSV';
  encoding: 'UTF-8' | 'UTF-8 with BOM';
  headers: string[]; // Unique internal column keys matching header order
  rawHeaders: string[]; // Exact original header labels from row 1
  rows: Array<Record<string, string>>;
  rowLineNumbers: number[]; // 1-based source file line number per row
  structuralIssues: CsvStructuralIssue[];
  isSampleDataset: boolean;
}

export type MappingConfidence = 'exact' | 'token' | 'ambiguous' | 'unmapped';

export interface MappingSuggestion {
  sourceHeader: string;
  rawHeader: string;
  suggestedField: MetaFieldKey | null;
  candidateFields: MetaFieldKey[];
  confidence: MappingConfidence;
  reason: string;
  requiresConfirmation: boolean;
  sampleValuesMasked: string[];
}

export type DateFormatPreference =
  | 'auto'
  | 'YYYY-MM-DD'
  | 'MM/DD/YYYY'
  | 'DD/MM/YYYY'
  | 'UNIX_SECONDS'
  | 'UNIX_MILLISECONDS';

export type DuplicatePolicy = 'exclude_subsequent' | 'flag_only';

export interface PreflightConfig {
  columnMappings: Record<string, MetaFieldKey | ''>;
  confirmedUncertainHeaders: Record<string, boolean>;
  actionSourceMode: 'fixed' | 'column';
  fixedActionSource: NonWebActionSource | '';
  eventNameMode: 'fixed' | 'column';
  fixedEventName: string;
  dateFormatPreference: DateFormatPreference;
  timezone: string; // Empty string means unset — never silently guessed
  defaultPhoneCountryCode: string; // Digits only e.g. '1', '44', or ''
  hashExternalId: boolean;
  alreadyHashedColumns: Record<string, boolean>;
  duplicatePolicy: DuplicatePolicy;
  referenceNowUnix?: number;
}

export interface MappingValidationSummary {
  missingRequired: string[];
  duplicateDestinations: Array<{ field: MetaFieldKey; headers: string[] }>;
  unconfirmedSuggestions: string[];
  unmappedHeaders: string[];
  canRunValidation: boolean;
}

export type DiagnosticSeverity = 'error' | 'warning';

export interface FieldDiagnostic {
  severity: DiagnosticSeverity;
  code: string;
  sourceHeader?: string;
  targetField?: MetaFieldKey | 'row';
  maskedOriginalValue?: string;
  normalizedPreview?: string;
  message: string;
  recommendation: string;
}

export type RowValidationStatus = 'valid' | 'warning' | 'error' | 'duplicate_excluded';

export interface MetaServerEvent {
  event_name: string;
  event_time: number;
  action_source: NonWebActionSource;
  event_id?: string;
  user_data: Record<string, string | string[]>;
  custom_data?: Record<string, string | number | string[]>;
}

export interface MetaCapiPayload {
  data: MetaServerEvent[];
}

export interface PreparedFieldTrace {
  sourceHeader: string;
  targetField: MetaFieldKey;
  maskedOriginal: string;
  normalizedMasked: string;
  outputPreview: string;
  wasHashed: boolean;
  wasAlreadyHashed: boolean;
}

export interface ValidatedRow {
  rowIndex: number; // 0-based index in dataset.rows
  rowNumber: number; // 1-based data row number
  sourceLineNumber: number; // 1-based file line number
  status: RowValidationStatus;
  isDuplicate: boolean;
  duplicateGroupRows?: number[];
  includedInExport: boolean;
  eventNameDisplay: string;
  eventTimeDisplay: string;
  eventTimeUnix: number | null;
  actionSourceDisplay: string;
  maskedEventId: string;
  errorCount: number;
  warningCount: number;
  diagnostics: FieldDiagnostic[];
  fieldTraces: PreparedFieldTrace[];
  event?: MetaServerEvent;
}

export interface ValidationSummary {
  totalRows: number;
  validRows: number; // Clean valid + valid with warnings that are included in export
  cleanValidRows: number;
  warningRows: number;
  errorRows: number;
  duplicateRows: number;
  excludedRows: number;
  validPercentage: number;
  exportReady: boolean;
}

export interface ValidationReport {
  generatedAtIso: string;
  specVersion: string;
  datasetId: string;
  fileName: string;
  summary: ValidationSummary;
  structuralIssues: CsvStructuralIssue[];
  mappingSummary: MappingValidationSummary;
  rows: ValidatedRow[];
  payload: MetaCapiPayload;
}
