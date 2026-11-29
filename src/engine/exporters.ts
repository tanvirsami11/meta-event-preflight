import Papa from 'papaparse';
import { maskValueForField } from './redaction';
import type {
  ParsedDataset,
  PreflightConfig,
  ValidationReport,
} from './types';

export function serializeCapiPayloadJson(report: ValidationReport): string {
  return JSON.stringify(
    {
      data: report.payload.data,
    },
    null,
    2
  );
}

/**
 * Generates an RFC 4180 CSV containing all excluded rows (blocking errors and excluded duplicates)
 * with sensitive PII columns redacted/masked so diagnostic shares never leak raw customer identifiers.
 */
export function serializeExcludedRowsCsv(
  dataset: ParsedDataset,
  config: PreflightConfig,
  report: ValidationReport
): string {
  const excludedRows = report.rows.filter((r) => !r.includedInExport);

  const metaColumns = [
    'preflight_row_number',
    'source_line_number',
    'exclusion_status',
    'error_codes',
    'diagnostic_explanations',
    'recommended_fixes',
  ];

  const csvHeaders = [
    ...metaColumns,
    ...dataset.headers.map((h) => `${h} [masked]`),
  ];

  const dataMatrix = excludedRows.map((validatedRow) => {
    const rawRow = dataset.rows[validatedRow.rowIndex] ?? {};
    const codes = validatedRow.diagnostics.map((d) => d.code).join(' · ');
    const explanations = validatedRow.diagnostics
      .map((d) => `[${d.severity.toUpperCase()}] ${d.message}`)
      .join(' | ');
    const fixes = validatedRow.diagnostics
      .map((d) => d.recommendation)
      .filter(Boolean)
      .join(' | ');

    const maskedSourceCells = dataset.headers.map((header) => {
      const target = config.columnMappings[header] || null;
      const rawCell = rawRow[header] ?? '';
      return maskValueForField(rawCell, target, header);
    });

    return [
      String(validatedRow.rowNumber),
      String(validatedRow.sourceLineNumber),
      validatedRow.status,
      codes,
      explanations,
      fixes,
      ...maskedSourceCells,
    ];
  });

  return Papa.unparse(
    {
      fields: csvHeaders,
      data: dataMatrix,
    },
    {
      quotes: true,
      newline: '\r\n',
    }
  );
}

export function serializeValidationReportJson(report: ValidationReport): string {
  const safeReport = {
    tool: 'Meta Event Preflight',
    generated_at: report.generatedAtIso,
    meta_capi_spec_reviewed: report.specVersion,
    disclaimer:
      'Your data has passed the checks performed by this tool where marked valid. This report reflects local browser preflight checks only; events have not been sent to Meta, and acceptance or attribution is not guaranteed.',
    file_name: report.fileName,
    summary: report.summary,
    structural_issues: report.structuralIssues,
    row_diagnostics: report.rows
      .filter((r) => r.diagnostics.length > 0)
      .map((r) => ({
        row_number: r.rowNumber,
        source_line_number: r.sourceLineNumber,
        status: r.status,
        included_in_export: r.includedInExport,
        event_name: r.eventNameDisplay,
        action_source: r.actionSourceDisplay,
        masked_event_id: r.maskedEventId,
        diagnostics: r.diagnostics.map((d) => ({
          severity: d.severity,
          code: d.code,
          source_header: d.sourceHeader ?? null,
          target_field: d.targetField ?? null,
          masked_original_value: d.maskedOriginalValue ?? null,
          message: d.message,
          recommendation: d.recommendation,
        })),
      })),
  };

  return JSON.stringify(safeReport, null, 2);
}

export function serializeValidationReportCsv(report: ValidationReport): string {
  const fields = [
    'row_number',
    'source_line_number',
    'row_status',
    'included_in_export',
    'severity',
    'diagnostic_code',
    'source_column',
    'meta_field',
    'masked_value',
    'explanation',
    'recommended_correction',
  ];

  const rows: string[][] = [];

  for (const r of report.rows) {
    if (r.diagnostics.length === 0) {
      continue;
    }
    for (const d of r.diagnostics) {
      rows.push([
        String(r.rowNumber),
        String(r.sourceLineNumber),
        r.status,
        r.includedInExport ? 'yes' : 'no',
        d.severity,
        d.code,
        d.sourceHeader ?? '',
        d.targetField ?? '',
        d.maskedOriginalValue ?? '',
        d.message,
        d.recommendation,
      ]);
    }
  }

  return Papa.unparse(
    {
      fields,
      data: rows,
    },
    {
      quotes: true,
      newline: '\r\n',
    }
  );
}
