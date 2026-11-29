import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  CopyPlus,
  Search,
} from 'lucide-react';
import type { ValidatedRow, ValidationReport } from '../engine/types';
import { RowDetailDrawer } from './RowDetailDrawer';

export type RowFilterTab =
  | 'all'
  | 'valid'
  | 'warnings'
  | 'errors'
  | 'duplicates'
  | 'excluded';

interface ValidateStageProps {
  report: ValidationReport;
  onBackToMapping: () => void;
  onContinueToExport: () => void;
}

const PAGE_SIZE = 25;

export const ValidateStage: React.FC<ValidateStageProps> = ({
  report,
  onBackToMapping,
  onContinueToExport,
}) => {
  const [activeFilter, setActiveFilter] = useState<RowFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedRowNumber, setSelectedRowNumber] = useState<number | null>(null);

  // Mandatory Guard #3: Reset filter, search, pagination, and drawer whenever dataset or validation run changes
  useEffect(() => {
    setActiveFilter('all');
    setSearchQuery('');
    setCurrentPage(1);
    setSelectedRowNumber(null);
  }, [report.datasetId, report.generatedAtIso]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return report.rows.filter((row) => {
      if (activeFilter === 'valid' && !row.includedInExport) return false;
      if (activeFilter === 'warnings' && row.warningCount === 0) return false;
      if (activeFilter === 'errors' && row.status !== 'error') return false;
      if (activeFilter === 'duplicates' && !row.isDuplicate) return false;
      if (activeFilter === 'excluded' && row.includedInExport) return false;

      if (!q) return true;

      const rowMatch =
        String(row.rowNumber).includes(q) ||
        row.eventNameDisplay.toLowerCase().includes(q) ||
        row.actionSourceDisplay.toLowerCase().includes(q) ||
        row.maskedEventId.toLowerCase().includes(q) ||
        row.diagnostics.some(
          (d) =>
            d.code.toLowerCase().includes(q) ||
            d.message.toLowerCase().includes(q) ||
            (d.sourceHeader ?? '').toLowerCase().includes(q)
        );
      return rowMatch;
    });
  }, [report.rows, activeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const selectedRow: ValidatedRow | null = useMemo(() => {
    if (selectedRowNumber === null) return null;
    return report.rows.find((r) => r.rowNumber === selectedRowNumber) ?? null;
  }, [report.rows, selectedRowNumber]);

  const { summary } = report;

  const filterButtons: Array<{ key: RowFilterTab; label: string; count: number }> = [
    { key: 'all', label: 'All Rows', count: summary.totalRows },
    { key: 'valid', label: 'Valid (Exportable)', count: summary.validRows },
    {
      key: 'warnings',
      label: 'With Warnings',
      count: report.rows.filter((r) => r.warningCount > 0).length,
    },
    { key: 'errors', label: 'Blocking Errors', count: summary.errorRows },
    { key: 'duplicates', label: 'Duplicates', count: summary.duplicateRows },
    { key: 'excluded', label: 'Excluded', count: summary.excludedRows },
  ];

  const renderStatusBadge = (row: ValidatedRow) => {
    if (row.status === 'valid') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-success-line bg-success-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-success-ink">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          <span>Valid</span>
        </span>
      );
    }
    if (row.status === 'warning') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-warning-line bg-warning-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-warning-ink">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          <span>Valid · Warning</span>
        </span>
      );
    }
    if (row.status === 'duplicate_excluded') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-warning-line bg-warning-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-warning-ink">
          <CopyPlus className="h-3 w-3" aria-hidden="true" />
          <span>Duplicate · Excluded</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-danger-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-danger-ink">
        <Ban className="h-3 w-3" aria-hidden="true" />
        <span>Error · Excluded</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between md:px-6">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-ink md:text-xl">
            Step 3: Validation Results &amp; Row Diagnostics
          </h1>
          <p className="truncate text-xs text-ink-secondary">
            <span>{report.fileName}</span>
            <span aria-hidden="true"> · </span>
            <span>{summary.validPercentage}% ready for CAPI export</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToMapping}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Adjust Mapping</span>
          </button>

          <button
            type="button"
            onClick={onContinueToExport}
            className="inline-flex items-center gap-2 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover"
          >
            <span>Preview &amp; Export Results</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Readiness Banner */}
      <section
        aria-live="polite"
        className={`rounded-[14px] border p-4 md:p-5 ${
          summary.validRows === 0
            ? 'border-danger-line bg-danger-surface text-danger-ink'
            : summary.excludedRows > 0 || summary.warningRows > 0
              ? 'border-warning-line bg-warning-surface text-warning-ink'
              : 'border-success-line bg-success-surface text-success-ink'
        }`}
      >
        <div className="flex items-start gap-3">
          {summary.validRows === 0 ? (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : summary.excludedRows > 0 || summary.warningRows > 0 ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-bold text-ink">
              {summary.validRows === 0
                ? 'No valid events can be exported yet — fix blocking errors or mapping settings.'
                : summary.excludedRows === 0
                  ? `All ${summary.validRows.toLocaleString()} events passed preflight checks and are ready for export.`
                  : `${summary.validRows.toLocaleString()} of ${summary.totalRows.toLocaleString()} events (${summary.validPercentage}%) are valid for CAPI JSON export · ${summary.excludedRows.toLocaleString()} excluded.`}
            </p>
            <p className="text-xs text-ink-secondary">
              Click <span className="font-semibold text-ink">Inspect</span> on any row below to see
              plain-English diagnostics, masked values, and SHA-256 normalization output.
            </p>
          </div>
        </div>
      </section>

      {/* Summary Metric Cards */}
      <section aria-label="Validation summary metrics" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-secondary">Total Rows</p>
          <p className="mt-1 text-xl font-bold text-ink">{summary.totalRows.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-success-line bg-success-surface/60 p-3.5">
          <p className="text-xs font-medium text-success-ink">Valid Events</p>
          <p className="mt-1 text-xl font-bold text-success-ink">
            {summary.validRows.toLocaleString()} ({summary.validPercentage}%)
          </p>
        </div>
        <div className="rounded-xl border border-warning-line bg-warning-surface/60 p-3.5">
          <p className="text-xs font-medium text-warning-ink">With Warnings</p>
          <p className="mt-1 text-xl font-bold text-warning-ink">
            {summary.warningRows.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-danger-line bg-danger-surface/60 p-3.5">
          <p className="text-xs font-medium text-danger-ink">Blocking Errors</p>
          <p className="mt-1 text-xl font-bold text-danger-ink">
            {summary.errorRows.toLocaleString()}
          </p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-secondary">Duplicates</p>
          <p className="mt-1 text-xl font-bold text-ink">{summary.duplicateRows.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3.5 shadow-xs">
          <p className="text-xs font-medium text-ink-secondary">Excluded Rows</p>
          <p className="mt-1 text-xl font-bold text-ink">{summary.excludedRows.toLocaleString()}</p>
        </div>
      </section>

      {/* Filter Tabs + Search + Results Table */}
      <section
        aria-label="Row-level validation table"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6"
      >
        <div className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter validation rows"
            className="flex flex-wrap items-center gap-1.5"
          >
            {filterButtons.map((tab) => {
              const active = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveFilter(tab.key);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-surface-secondary text-ink-secondary hover:border-line-strong hover:text-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.2 text-[11px] ${
                      active ? 'bg-white/20 text-white' : 'bg-surface text-ink'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <label htmlFor="validation-search-input" className="sr-only">
              Search rows by event, source, or diagnostic message
            </label>
            <input
              id="validation-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search row #, event, error…"
              className="w-full rounded-[9px] border border-line-strong bg-surface py-2 pr-3 pl-9 text-xs text-ink placeholder:text-ink-muted"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-secondary text-[11px] font-semibold tracking-wide text-ink-secondary uppercase">
                <th className="py-2.5 pr-3 pl-3">Row #</th>
                <th className="px-3 py-2.5">Event Name</th>
                <th className="px-3 py-2.5">Event Time (Unix)</th>
                <th className="px-3 py-2.5">Action Source</th>
                <th className="px-3 py-2.5">Event ID (Masked)</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Diagnostics</th>
                <th className="py-2.5 pr-3 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-ink-secondary">
                    No rows match the selected filter and search query.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const primaryIssue = row.diagnostics[0];
                  return (
                    <tr key={row.rowNumber} className="hover:bg-surface-secondary/60">
                      <td className="py-3 pr-3 pl-3 font-mono font-semibold text-ink">
                        #{row.rowNumber}
                      </td>
                      <td className="px-3 py-3 font-medium text-ink">{row.eventNameDisplay}</td>
                      <td className="max-w-[190px] truncate px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {row.eventTimeUnix !== null ? row.eventTimeUnix : row.eventTimeDisplay}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {row.actionSourceDisplay}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-ink-secondary">
                        {row.maskedEventId}
                      </td>
                      <td className="px-3 py-3">{renderStatusBadge(row)}</td>
                      <td className="max-w-[260px] px-3 py-3">
                        {row.diagnostics.length === 0 ? (
                          <span className="text-[11px] text-ink-muted">0 issues</span>
                        ) : (
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[11px] font-medium text-ink">
                              <span>
                                {row.errorCount} error{row.errorCount === 1 ? '' : 's'}
                              </span>
                              <span aria-hidden="true"> · </span>
                              <span>
                                {row.warningCount} warning{row.warningCount === 1 ? '' : 's'}
                              </span>
                            </p>
                            {primaryIssue && (
                              <p className="truncate text-[11px] text-ink-secondary">
                                {primaryIssue.message}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedRowNumber(row.rowNumber)}
                          className="rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-xs font-semibold text-brand transition hover:border-brand hover:bg-brand-subtle"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-xs text-ink-secondary">
            <span>
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredRows.length)} of{' '}
              {filteredRows.length.toLocaleString()} matching rows
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-semibold text-ink disabled:opacity-50"
              >
                Previous
              </button>
              <span className="font-medium text-ink">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 font-semibold text-ink disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      <RowDetailDrawer
        row={selectedRow}
        onClose={() => setSelectedRowNumber(null)}
        onReturnToMapping={onBackToMapping}
      />
    </div>
  );
};
