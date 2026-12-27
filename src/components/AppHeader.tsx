import React from 'react';
import { Check, ShieldCheck } from 'lucide-react';

export type WorkflowStage = 'upload' | 'map' | 'validate' | 'export';

interface AppHeaderProps {
  currentStage: WorkflowStage;
  hasDataset: boolean;
  hasValidationReport: boolean;
  onSelectStage: (stage: WorkflowStage) => void;
}

const STAGES: ReadonlyArray<{
  key: WorkflowStage;
  stepNum: number;
  label: string;
}> = [
  { key: 'upload', stepNum: 1, label: 'Upload' },
  { key: 'map', stepNum: 2, label: 'Map Fields' },
  { key: 'validate', stepNum: 3, label: 'Validate' },
  { key: 'export', stepNum: 4, label: 'Export' },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  currentStage,
  hasDataset,
  hasValidationReport,
  onSelectStage,
}) => {
  const activeIdx = STAGES.findIndex((s) => s.key === currentStage);

  const isStageReachable = (stage: WorkflowStage): boolean => {
    if (stage === 'upload') return true;
    if (stage === 'map') return hasDataset;
    if (stage === 'validate' || stage === 'export') return hasDataset && hasValidationReport;
    return false;
  };

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto max-w-[1180px] px-4 py-4 md:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#0B3D36] shadow-xs"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 32 32"
                  className="h-6 w-6"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect
                    x="4"
                    y="5"
                    width="24"
                    height="22"
                    rx="5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M9.5 12H18.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M9.5 17.5H14.5"
                    stroke="#2FBF9B"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M17.5 19.5L20 22L24.5 16.5"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-lg font-semibold tracking-tight text-ink">
                    Meta Event Preflight
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-secondary px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-secondary">
                    <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span>Local SHA-256 · CAPI v25.0</span>
                  </span>
                </div>
                <p className="truncate text-xs text-ink-secondary">
                  Offline &amp; CRM conversion validator for Meta Conversions API
                </p>
              </div>
            </div>
          </div>

          <nav aria-label="Workflow progress" className="min-w-0">
            <ol className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              {STAGES.map((stage, idx) => {
                const isActive = stage.key === currentStage;
                const isCompleted = idx < activeIdx && isStageReachable(stage.key);
                const reachable = isStageReachable(stage.key);

                return (
                  <li key={stage.key} className="min-w-0">
                    <button
                      type="button"
                      disabled={!reachable}
                      onClick={() => reachable && onSelectStage(stage.key)}
                      aria-current={isActive ? 'step' : undefined}
                      className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap sm:w-auto ${
                        isActive
                          ? 'border-brand bg-brand text-white shadow-xs'
                          : isCompleted
                            ? 'border-brand/30 bg-brand-subtle text-brand hover:border-brand'
                            : reachable
                              ? 'border-line bg-surface text-ink hover:border-line-strong hover:bg-surface-secondary'
                              : 'cursor-not-allowed border-line bg-surface-secondary text-ink-muted opacity-75'
                      }`}
                    >
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : isCompleted
                              ? 'bg-brand text-white'
                              : 'bg-neutral-surface text-ink-secondary'
                        }`}
                        aria-hidden="true"
                      >
                        {isCompleted ? <Check className="h-3 w-3" /> : stage.stepNum}
                      </span>
                      <span>{stage.label}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </div>
    </header>
  );
};
