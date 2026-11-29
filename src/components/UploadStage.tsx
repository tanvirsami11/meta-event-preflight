import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Lock,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { META_SPEC_REFERENCE } from '../engine/metaSpec';
import type { SamplePresetKey } from '../engine/sampleDatasets';
import type { ParsedDataset } from '../engine/types';
import { formatFileSize } from '../utils/download';

interface UploadStageProps {
  dataset: ParsedDataset | null;
  isParsing: boolean;
  uploadError: string | null;
  onUploadFile: (file: File) => void;
  onLoadSample: (preset: SamplePresetKey) => void;
  onDownloadSampleCsv: () => void;
  onRemoveDataset: () => void;
  onContinueToMapping: () => void;
}

export const UploadStage: React.FC<UploadStageProps> = ({
  dataset,
  isParsing,
  uploadError,
  onUploadFile,
  onLoadSample,
  onDownloadSampleCsv,
  onRemoveDataset,
  onContinueToMapping,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  const maxMb = Math.round(META_SPEC_REFERENCE.maxFileSizeBytes / (1024 * 1024));

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-7">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-md border border-brand/20 bg-brand-subtle px-2.5 py-1 text-xs font-semibold text-brand">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>100% Browser-Side Preflight · Zero Server File Uploads</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-ink md:text-3xl">
            Prepare and validate your CRM conversion data before sending it to Meta.
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary md:text-base">
            Transform CRM, POS, and offline sales CSV or TSV exports into validated, SHA-256
            normalized Meta Conversions API (<span className="font-mono">v25.0</span>) server-event
            JSON payloads — and catch missing timestamps, missing country codes, or duplicate event
            IDs before submission.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowHowItWorks((prev) => !prev)}
              aria-expanded={showHowItWorks}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-hover"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showHowItWorks ? 'Hide how it works' : 'How Meta Event Preflight works'}</span>
            </button>
          </div>
        </div>

        {showHowItWorks && (
          <div className="mt-5 grid gap-4 rounded-xl border border-line bg-surface-secondary p-4 text-xs text-ink-secondary md:grid-cols-3">
            <div className="space-y-1">
              <p className="font-semibold text-ink">1. Map &amp; Configure Explicitly</p>
              <p>
                Match your CRM columns to Meta <span className="font-mono">user_data</span> and{' '}
                <span className="font-mono">custom_data</span> fields, pick an explicit non-web{' '}
                <span className="font-mono">action_source</span>, and confirm timezone interpretation.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-ink">2. Normalize &amp; Hash Locally</p>
              <p>
                Emails, phone numbers, names, and postal codes are normalized per Meta rules and
                hashed with Web Crypto SHA-256 locally, while non-hashable IDs (<span className="font-mono">lead_id</span>, <span className="font-mono">fbc</span>) stay raw.
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-ink">3. Fix Errors &amp; Export Clean JSON</p>
              <p>
                Inspect plain-English row diagnostics, exclude broken or duplicate records, and
                download a <span className="font-mono">{`{"data": [...]}`}</span> CAPI request body plus a masked error report.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Upload Dropzone Card */}
      <section
        aria-label="Upload CRM CSV or TSV"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-7"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-10 text-center transition md:px-8 ${
            isDragging
              ? 'border-brand bg-brand-subtle/60'
              : 'border-line-strong bg-surface-secondary/70 hover:border-brand/60'
          }`}
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-subtle text-brand">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-ink md:text-lg">
            Drag and drop your CRM or POS export here
          </h2>
          <p className="mt-1 max-w-xl text-xs text-ink-secondary md:text-sm">
            Supports UTF-8 and UTF-8 BOM <span className="font-semibold text-ink">.csv</span> and{' '}
            <span className="font-semibold text-ink">.tsv</span> files up to {maxMb} MB or{' '}
            {META_SPEC_REFERENCE.maxRowsAllowed.toLocaleString()} rows. Leading zeros, quoted commas,
            and international UTF-8 characters are preserved.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              id="crm-file-upload-input"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Upload CSV or TSV file"
            />
            <button
              type="button"
              disabled={isParsing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover disabled:opacity-60"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>{isParsing ? 'Inspecting File…' : 'Browse CSV or TSV File'}</span>
            </button>

            <button
              type="button"
              onClick={() => onLoadSample('mixed_diagnostic')}
              className="inline-flex items-center gap-2 rounded-[9px] border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-secondary"
            >
              <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>Try Diagnostic Sample</span>
            </button>

            <button
              type="button"
              onClick={() => onLoadSample('clean_pos_batch')}
              className="inline-flex items-center gap-2 rounded-[9px] border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink-secondary transition hover:border-line-strong hover:text-ink"
            >
              <span>Load Clean POS Sample</span>
            </button>

            <button
              type="button"
              onClick={onDownloadSampleCsv}
              className="inline-flex items-center gap-1.5 rounded-[9px] border border-line bg-surface px-3.5 py-2.5 text-xs font-semibold text-ink-secondary transition hover:border-line-strong hover:text-ink"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download Sample CSV</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-ink-secondary">
            <span className="font-medium text-ink">Privacy note:</span> Your file never leaves your
            device. No Meta account login or API token is used.
          </p>
        </div>

        {/* Upload Error Alert */}
        {uploadError && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-xl border border-danger-line bg-danger-surface p-4 text-sm text-danger-ink"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold">Unable to load file</p>
              <p className="text-xs leading-relaxed">{uploadError}</p>
            </div>
          </div>
        )}
      </section>

      {/* Parsed File Inspection Summary */}
      {dataset && (
        <section
          aria-label="Detected file summary"
          className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-7"
        >
          <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-success-line bg-success-surface px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-success-ink">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>File Inspected</span>
                </span>
                {dataset.isSampleDataset && (
                  <span className="inline-flex items-center rounded-md border border-brand/25 bg-brand-subtle px-2 py-0.5 text-xs font-medium whitespace-nowrap text-brand">
                    Synthetic Sample Dataset
                  </span>
                )}
              </div>
              <h2 className="truncate text-lg font-semibold text-ink" title={dataset.fileName}>
                {dataset.fileName}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onRemoveDataset}
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink-secondary transition hover:border-danger-line hover:bg-danger-surface hover:text-danger-ink"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove File &amp; Start Over</span>
              </button>

              <button
                type="button"
                onClick={onContinueToMapping}
                className="inline-flex items-center gap-2 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover"
              >
                <span>Continue to Field Mapping</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-secondary p-3.5">
              <dt className="text-xs font-medium text-ink-secondary">Detected Format</dt>
              <dd className="mt-1 text-base font-semibold text-ink">
                {dataset.detectedFormat} ({dataset.delimiter === '\t' ? 'Tab' : 'Comma'})
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-surface-secondary p-3.5">
              <dt className="text-xs font-medium text-ink-secondary">Encoding</dt>
              <dd className="mt-1 text-base font-semibold text-ink">{dataset.encoding}</dd>
            </div>
            <div className="rounded-xl border border-line bg-surface-secondary p-3.5">
              <dt className="text-xs font-medium text-ink-secondary">Data Rows</dt>
              <dd className="mt-1 text-base font-semibold text-ink">
                {dataset.rows.length.toLocaleString()}
              </dd>
            </div>
            <div className="rounded-xl border border-line bg-surface-secondary p-3.5">
              <dt className="text-xs font-medium text-ink-secondary">Columns · File Size</dt>
              <dd className="mt-1 text-base font-semibold text-ink">
                {dataset.headers.length} · {formatFileSize(dataset.fileSizeBytes)}
              </dd>
            </div>
          </dl>

          <div className="mt-5 space-y-2">
            <h3 className="text-xs font-semibold tracking-wide text-ink-secondary uppercase">
              Parsed Column Headers ({dataset.headers.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {dataset.headers.map((header, i) => (
                <span
                  key={header}
                  className="inline-flex max-w-full items-center gap-1.5 truncate rounded-md border border-line bg-surface-secondary px-2.5 py-1 font-mono text-xs text-ink"
                >
                  <span className="text-ink-muted">#{i + 1}</span>
                  <span className="truncate">{header}</span>
                </span>
              ))}
            </div>
          </div>

          {dataset.structuralIssues.length > 0 && (
            <div
              role="region"
              aria-label="Structural file warnings"
              className="mt-5 space-y-2 rounded-xl border border-warning-line bg-warning-surface p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-warning-ink">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Immediate Structural Findings ({dataset.structuralIssues.length})
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-warning-ink">
                {dataset.structuralIssues.slice(0, 8).map((issue, idx) => (
                  <li key={`${issue.code}_${idx}`} className="leading-relaxed">
                    <span className="font-semibold uppercase">[{issue.severity}]</span>{' '}
                    {issue.message}
                  </li>
                ))}
                {dataset.structuralIssues.length > 8 && (
                  <li className="font-medium">
                    +{dataset.structuralIssues.length - 8} additional structural issues will be
                    highlighted in row diagnostics.
                  </li>
                )}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
