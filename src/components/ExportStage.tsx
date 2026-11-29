import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Code2,
  Download,
  FileWarning,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  serializeCapiPayloadJson,
  serializeExcludedRowsCsv,
  serializeValidationReportCsv,
  serializeValidationReportJson,
} from '../engine/exporters';
import type {
  ParsedDataset,
  PreflightConfig,
  ValidationReport,
} from '../engine/types';
import { stripFileExtension, triggerBrowserDownload } from '../utils/download';

interface ExportStageProps {
  dataset: ParsedDataset;
  config: PreflightConfig;
  report: ValidationReport;
  onBackToValidation: () => void;
  onStartNewImport: () => void;
}

const MAX_PREVIEW_EVENTS = 25;

export const ExportStage: React.FC<ExportStageProps> = ({
  dataset,
  config,
  report,
  onBackToValidation,
  onStartNewImport,
}) => {
  const [copiedJson, setCopiedJson] = useState(false);

  const fullCapiJson = useMemo(() => serializeCapiPayloadJson(report), [report]);
  const previewJson = useMemo(() => {
    const events = report.payload.data;
    if (events.length <= MAX_PREVIEW_EVENTS) {
      return fullCapiJson;
    }
    return JSON.stringify(
      {
        data: events.slice(0, MAX_PREVIEW_EVENTS),
        _preview_note: `Showing first ${MAX_PREVIEW_EVENTS} of ${events.length} valid events. Copy JSON or Download JSON exports all ${events.length} valid events.`,
      },
      null,
      2
    );
  }, [report, fullCapiJson]);

  const baseSlug = stripFileExtension(dataset.fileName);
  const { summary } = report;

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(fullCapiJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2500);
    } catch {
      // Fallback textarea copy if clipboard API is restricted
      const ta = document.createElement('textarea');
      ta.value = fullCapiJson;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2500);
    }
  };

  const handleDownloadValidJson = () => {
    triggerBrowserDownload(
      fullCapiJson,
      `${baseSlug}-meta-capi-payload.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleDownloadExcludedCsv = () => {
    const csv = serializeExcludedRowsCsv(dataset, config, report);
    triggerBrowserDownload(
      csv,
      `${baseSlug}-excluded-rows-masked.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadReportCsv = () => {
    const csv = serializeValidationReportCsv(report);
    triggerBrowserDownload(
      csv,
      `${baseSlug}-validation-report.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleDownloadReportJson = () => {
    const json = serializeValidationReportJson(report);
    triggerBrowserDownload(
      json,
      `${baseSlug}-validation-report.json`,
      'application/json;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between md:px-6">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-ink md:text-xl">
            Step 4: Preview &amp; Export Meta Conversions API Payload
          </h1>
          <p className="truncate text-xs text-ink-secondary">
            <span>{dataset.fileName}</span>
            <span aria-hidden="true"> · </span>
            <span>{summary.validRows.toLocaleString()} valid events prepared</span>
            <span aria-hidden="true"> · </span>
            <span>{summary.excludedRows.toLocaleString()} excluded</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToValidation}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Validation</span>
          </button>

          <button
            type="button"
            onClick={onStartNewImport}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start a New Import</span>
          </button>
        </div>
      </div>

      {/* Export Summary Metrics */}
      <section aria-label="Export readiness summary" className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-medium text-ink-secondary">Total Processed</p>
          <p className="mt-1 text-xl font-bold text-ink">{summary.totalRows.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-success-line bg-success-surface/60 p-4">
          <p className="text-xs font-medium text-success-ink">Valid Prepared</p>
          <p className="mt-1 text-xl font-bold text-success-ink">
            {summary.validRows.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 shadow-xs">
          <p className="text-xs font-medium text-ink-secondary">Excluded Records</p>
          <p className="mt-1 text-xl font-bold text-ink">{summary.excludedRows.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-warning-line bg-warning-surface/60 p-4">
          <p className="text-xs font-medium text-warning-ink">Warnings Remaining</p>
          <p className="mt-1 text-xl font-bold text-warning-ink">
            {summary.warningRows.toLocaleString()}
          </p>
        </div>
        <div className="col-span-2 rounded-xl border border-line bg-surface p-4 shadow-xs sm:col-span-1">
          <p className="text-xs font-medium text-ink-secondary">Export Status</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-ink">
            {summary.validRows > 0 ? (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-ink" aria-hidden="true" />
                <span>Ready</span>
              </>
            ) : (
              <>
                <AlertCircle className="h-4 w-4 shrink-0 text-danger-ink" aria-hidden="true" />
                <span>0 Valid</span>
              </>
            )}
          </p>
        </div>
      </section>

      {/* Required Preflight Disclaimer */}
      <section
        aria-label="Important Meta submission disclaimer"
        className="rounded-[14px] border border-brand/25 bg-brand-subtle/70 p-4 md:p-5"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1.5 text-xs leading-relaxed break-words text-ink">
            <p className="font-semibold">
              Your data has passed the checks performed by this tool. This export is prepared for
              Meta Conversions API submission. It has not been sent to Meta, and acceptance or
              attribution is not guaranteed.
            </p>
            <p className="text-ink-secondary">
              Send the <span className="font-mono">{`{"data": [...]}`}</span> payload from your own
              server or integration tool to{' '}
              <span className="font-mono break-all">
                https://graph.facebook.com/v25.0/&lt;DATASET_ID&gt;/events
              </span>
              . No access tokens or Meta credentials are included in this file, and SHA-256 hashing
              does not by itself establish user consent.
            </p>
          </div>
        </div>
      </section>

      {/* Download & Action Cards */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Valid CAPI JSON Export Card */}
        <section className="flex flex-col justify-between rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-success-line bg-success-surface px-2.5 py-0.5 text-xs font-semibold text-success-ink">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Primary Deliverable · CAPI Server-Event Body</span>
            </div>
            <h2 className="text-base font-bold text-ink">
              Valid Events JSON (<span className="font-mono">data</span> Array)
            </h2>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Contains {summary.validRows.toLocaleString()} validated offline/non-web server events
              with normalized SHA-256 hashed <span className="font-mono">user_data</span>,
              unhashed technical IDs where required, and 10-digit Unix second timestamps. Excluded
              rows are omitted.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={summary.validRows === 0}
              onClick={handleDownloadValidJson}
              className="inline-flex items-center gap-2 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Valid Events JSON</span>
            </button>

            <button
              type="button"
              disabled={summary.validRows === 0}
              onClick={handleCopyJson}
              className="inline-flex items-center gap-2 rounded-[9px] border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copiedJson ? (
                <>
                  <Check className="h-4 w-4 text-success-ink" aria-hidden="true" />
                  <span>Copied JSON!</span>
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Excluded Rows & Diagnostic Reports Card */}
        <section className="flex flex-col justify-between rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-warning-line bg-warning-surface px-2.5 py-0.5 text-xs font-semibold text-warning-ink">
              <FileWarning className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remediation &amp; Audit Reports (PII Masked)</span>
            </div>
            <h2 className="text-base font-bold text-ink">
              Excluded Rows &amp; Validation Diagnostics
            </h2>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Share diagnostic reports safely with CRM or operations teams: sensitive customer
              identifiers (emails, phones, IDs) are masked while row numbers, error codes, and
              recommended fixes remain intact.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadExcludedCsv}
              className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
            >
              <Download className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span>Download Excluded Rows CSV ({summary.excludedRows})</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReportCsv}
              className="inline-flex items-center gap-1.5 rounded-[9px] border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink-secondary transition hover:border-line-strong hover:text-ink"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Validation Report CSV</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReportJson}
              className="inline-flex items-center gap-1.5 rounded-[9px] border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink-secondary transition hover:border-line-strong hover:text-ink"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Validation Report JSON</span>
            </button>
          </div>
        </section>
      </div>

      {/* Technical CAPI JSON Payload Preview */}
      <section
        aria-label="Meta Conversions API JSON payload preview"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-brand" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">
              Meta CAPI Request Body Preview (<span className="font-mono">{`{"data": [...]}`}</span>)
            </h2>
          </div>
          <span className="font-mono text-xs text-ink-secondary">
            {summary.validRows.toLocaleString()} event object{summary.validRows === 1 ? '' : 's'}
          </span>
        </div>

        <pre
          data-testid="capi-json-preview"
          className="max-h-[420px] overflow-auto rounded-xl border border-line bg-surface-secondary p-4 font-mono text-xs leading-relaxed text-ink"
        >
          {previewJson}
        </pre>
      </section>
    </div>
  );
};
