import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Hash,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ValidatedRow } from '../engine/types';

interface RowDetailDrawerProps {
  row: ValidatedRow | null;
  onClose: () => void;
  onReturnToMapping: () => void;
}

export const RowDetailDrawer: React.FC<RowDetailDrawerProps> = ({
  row,
  onClose,
  onReturnToMapping,
}) => {
  useEffect(() => {
    if (!row) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [row, onClose]);

  if (!row) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-row-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-surface shadow-2xl sm:max-w-[560px]">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 id="drawer-row-title" className="text-base font-bold text-ink">
              Row #{row.rowNumber} Diagnostics (Source Line {row.sourceLineNumber})
            </h2>
            <p className="text-xs text-ink-secondary">
              <span>{row.eventNameDisplay}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono">{row.actionSourceDisplay}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {row.includedInExport ? 'Included in CAPI Export' : 'Excluded from CAPI Export'}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close row diagnostics"
            className="rounded-lg border border-line p-2 text-ink-secondary transition hover:bg-surface-secondary hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Diagnostics Section */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wide text-ink-secondary uppercase">
              Validation Findings ({row.diagnostics.length})
            </h3>

            {row.diagnostics.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-success-line bg-success-surface p-3.5 text-xs font-medium text-success-ink">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  All mapped fields on this row passed Meta Conversions API formatting, timestamp,
                  and identifier normalization checks.
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {row.diagnostics.map((diag, idx) => {
                  const isError = diag.severity === 'error';
                  return (
                    <div
                      key={`${diag.code}_${idx}`}
                      className={`rounded-xl border p-3.5 text-xs ${
                        isError
                          ? 'border-danger-line bg-danger-surface text-danger-ink'
                          : 'border-warning-line bg-warning-surface text-warning-ink'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                        {isError ? (
                          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        <span className="uppercase">{diag.severity}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{diag.code}</span>
                        {diag.targetField && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{diag.targetField}</span>
                          </>
                        )}
                      </div>

                      <p className="mt-2 font-medium text-ink">{diag.message}</p>

                      {(diag.sourceHeader || diag.maskedOriginalValue) && (
                        <div className="mt-2 rounded-lg border border-black/10 bg-white/70 px-2.5 py-1.5 font-mono text-[11px] text-ink-secondary">
                          {diag.sourceHeader && <span>Column: {diag.sourceHeader}</span>}
                          {diag.sourceHeader && diag.maskedOriginalValue && (
                            <span aria-hidden="true"> · </span>
                          )}
                          {diag.maskedOriginalValue && (
                            <span>Masked value: {diag.maskedOriginalValue}</span>
                          )}
                        </div>
                      )}

                      {diag.recommendation && (
                        <p className="mt-2 text-[11px] leading-relaxed text-ink-secondary">
                          <span className="font-semibold text-ink">Recommended fix:</span>{' '}
                          {diag.recommendation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Prepared Field Trace (Masked) */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wide text-ink-secondary uppercase">
              Normalized &amp; Masked Field Trace
            </h3>
            {row.fieldTraces.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                No valid mapped fields could be prepared for this row.
              </p>
            ) : (
              <div className="divide-y divide-line rounded-xl border border-line bg-surface-secondary">
                {row.fieldTraces.map((trace, i) => (
                  <div key={`${trace.targetField}_${i}`} className="space-y-1 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-ink">
                        {trace.sourceHeader} → {trace.targetField}
                      </span>
                      {trace.wasHashed ? (
                        <span className="inline-flex items-center gap-1 rounded bg-brand-subtle px-2 py-0.5 text-[11px] font-medium text-brand">
                          <Hash className="h-3 w-3" aria-hidden="true" />
                          <span>SHA-256 Hashed</span>
                        </span>
                      ) : trace.wasAlreadyHashed ? (
                        <span className="inline-flex items-center gap-1 rounded bg-brand-subtle px-2 py-0.5 text-[11px] font-medium text-brand">
                          <Shield className="h-3 w-3" aria-hidden="true" />
                          <span>Pre-Hashed Preserved</span>
                        </span>
                      ) : (
                        <span className="rounded bg-neutral-surface px-2 py-0.5 text-[11px] font-medium text-neutral-ink">
                          Unhashed Parameter
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] break-all text-ink-secondary">
                      <span>Source (masked): {trace.maskedOriginal || '—'}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Output: {trace.outputPreview || '—'}</span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Resulting Server Event JSON for this Row */}
          {row.event && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold tracking-wide text-ink-secondary uppercase">
                Prepared Meta CAPI Event Object
              </h3>
              <pre className="overflow-x-auto rounded-xl border border-line bg-surface-secondary p-3.5 font-mono text-[11px] leading-relaxed text-ink">
                {JSON.stringify(row.event, null, 2)}
              </pre>
            </section>
          )}
        </div>

        {/* Drawer Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-secondary px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onReturnToMapping();
            }}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Adjust Mapping &amp; Settings</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-[9px] bg-brand px-4 py-2 text-xs font-semibold text-white transition hover:bg-brand-hover"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
