import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  Info,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ACTION_SOURCE_OPTIONS,
  COMMON_TIMEZONES,
  HASH_REQUIRED_USER_FIELDS,
  META_FIELD_DEFINITIONS,
  META_FIELD_MAP,
  NEVER_HASH_USER_FIELDS,
  STANDARD_META_EVENTS,
  type MetaFieldCategory,
  type MetaFieldKey,
  type NonWebActionSource,
} from '../engine/metaSpec';
import type {
  DateFormatPreference,
  DuplicatePolicy,
  MappingSuggestion,
  MappingValidationSummary,
  MetaServerEvent,
  ParsedDataset,
  PreflightConfig,
} from '../engine/types';
import { validateDataset } from '../engine/validator';

interface MappingStageProps {
  dataset: ParsedDataset;
  suggestions: MappingSuggestion[];
  config: PreflightConfig;
  mappingSummary: MappingValidationSummary;
  isValidating: boolean;
  onUpdateConfig: (updater: (prev: PreflightConfig) => PreflightConfig) => void;
  onBackToUpload: () => void;
  onRunValidation: () => void;
}

const CATEGORY_LABELS: Record<MetaFieldCategory, string> = {
  event_core: 'Core Event Parameters',
  user_data_hashed: 'Customer Matching (user_data — SHA-256 Required)',
  user_data_recommended_hash: 'Customer Matching (user_data — SHA-256 Recommended)',
  user_data_unhashed: 'Customer Context / Ad IDs (user_data — Never Hashed)',
  custom_data: 'Transaction & Custom Data (custom_data)',
};

const CATEGORY_ORDER: MetaFieldCategory[] = [
  'event_core',
  'user_data_hashed',
  'user_data_recommended_hash',
  'user_data_unhashed',
  'custom_data',
];

export const MappingStage: React.FC<MappingStageProps> = ({
  dataset,
  suggestions,
  config,
  mappingSummary,
  isValidating,
  onUpdateConfig,
  onBackToUpload,
  onRunValidation,
}) => {
  const [livePreviewEvent, setLivePreviewEvent] = useState<MetaServerEvent | null>(null);
  const [livePreviewDiagnostics, setLivePreviewDiagnostics] = useState<string[]>([]);

  // Compute live preview of Row 1 whenever mapping or config changes
  useEffect(() => {
    let cancelled = false;
    const singleRowDataset: ParsedDataset = {
      ...dataset,
      rows: dataset.rows.slice(0, 1),
      rowLineNumbers: dataset.rowLineNumbers.slice(0, 1),
      structuralIssues: dataset.structuralIssues.filter((i) => !i.rowNumber || i.rowNumber <= 1),
    };

    validateDataset(singleRowDataset, config, suggestions)
      .then((res) => {
        if (cancelled) return;
        const first = res.rows[0];
        setLivePreviewEvent(first?.event ?? null);
        setLivePreviewDiagnostics(
          first ? first.diagnostics.map((d) => `[${d.severity.toUpperCase()}] ${d.message}`) : []
        );
      })
      .catch(() => {
        if (!cancelled) {
          setLivePreviewEvent(null);
          setLivePreviewDiagnostics([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dataset, config, suggestions]);

  const duplicateFieldSet = new Set(mappingSummary.duplicateDestinations.map((d) => d.field));

  const handleColumnTargetChange = (header: string, value: string) => {
    const typedVal = value as MetaFieldKey | '';
    onUpdateConfig((prev) => {
      const nextMappings = { ...prev.columnMappings, [header]: typedVal };
      const nextConfirmed = { ...prev.confirmedUncertainHeaders, [header]: true };

      // Automatically sync eventNameMode / actionSourceMode when user maps or unmaps those columns
      const hasEventNameCol = Object.values(nextMappings).includes('event_name');
      const hasActionSourceCol = Object.values(nextMappings).includes('action_source');

      return {
        ...prev,
        columnMappings: nextMappings,
        confirmedUncertainHeaders: nextConfirmed,
        eventNameMode: hasEventNameCol ? 'column' : prev.eventNameMode === 'column' ? 'fixed' : prev.eventNameMode,
        actionSourceMode: hasActionSourceCol
          ? 'column'
          : prev.actionSourceMode === 'column'
            ? 'fixed'
            : prev.actionSourceMode,
      };
    });
  };

  const handleConfirmSuggestion = (header: string, suggestedField: MetaFieldKey) => {
    handleColumnTargetChange(header, suggestedField);
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between md:px-6">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-ink md:text-xl">
            Step 2: Configure Event Settings &amp; Map Columns
          </h1>
          <p className="truncate text-xs text-ink-secondary">
            File: <span className="font-medium text-ink">{dataset.fileName}</span> ·{' '}
            {dataset.rows.length.toLocaleString()} rows · {dataset.headers.length} columns
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToUpload}
            className="inline-flex items-center gap-1.5 rounded-[9px] border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-surface-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Upload</span>
          </button>

          <button
            type="button"
            disabled={!mappingSummary.canRunValidation || isValidating}
            onClick={onRunValidation}
            className="inline-flex items-center gap-2 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-55"
          >
            <span>
              {isValidating
                ? 'Validating & Hashing…'
                : `Validate ${dataset.rows.length.toLocaleString()} Rows`}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Global Event & Normalization Settings */}
      <section
        aria-label="Event and timestamp settings"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6"
      >
        <div className="mb-4 flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-brand" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink">
            Event Source, Timestamp &amp; Hashing Settings
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Action Source Configuration */}
          <div className="space-y-1.5 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="action-source-mode" className="block text-xs font-semibold text-ink">
              Action Source (Required)
            </label>
            <select
              id="action-source-mode"
              value={config.actionSourceMode}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  actionSourceMode: e.target.value as 'fixed' | 'column',
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="fixed">Use one Action Source for all rows</option>
              <option value="column">Read from mapped action_source column</option>
            </select>

            {config.actionSourceMode === 'fixed' ? (
              <div className="pt-1.5">
                <label htmlFor="fixed-action-source" className="sr-only">
                  Select Non-Web Action Source
                </label>
                <select
                  id="fixed-action-source"
                  aria-label="Fixed Non-Web Action Source"
                  value={config.fixedActionSource}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      fixedActionSource: e.target.value as NonWebActionSource | '',
                    }))
                  }
                  className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
                >
                  <option value="">— Select non-web action_source —</option>
                  {ACTION_SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.value})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <p className="pt-1 text-[11px] text-ink-secondary">
                Reads per-row non-web values (<span className="font-mono">physical_store</span>,{' '}
                <span className="font-mono">phone_call</span>, etc.) from the mapped column.
              </p>
            )}
          </div>

          {/* Event Name Configuration */}
          <div className="space-y-1.5 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="event-name-mode" className="block text-xs font-semibold text-ink">
              Event Name (Required)
            </label>
            <select
              id="event-name-mode"
              value={config.eventNameMode}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  eventNameMode: e.target.value as 'fixed' | 'column',
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="fixed">Use one fixed Event Name for all rows</option>
              <option value="column">Read from mapped event_name column</option>
            </select>

            {config.eventNameMode === 'fixed' ? (
              <div className="pt-1.5">
                <label htmlFor="fixed-event-name" className="sr-only">
                  Fixed Event Name
                </label>
                <input
                  id="fixed-event-name"
                  aria-label="Fixed Event Name"
                  list="standard-meta-events-list"
                  value={config.fixedEventName}
                  onChange={(e) =>
                    onUpdateConfig((prev) => ({
                      ...prev,
                      fixedEventName: e.target.value,
                    }))
                  }
                  placeholder="e.g., Purchase or Lead"
                  className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
                />
                <datalist id="standard-meta-events-list">
                  {STANDARD_META_EVENTS.map((ev) => (
                    <option key={ev} value={ev} />
                  ))}
                </datalist>
              </div>
            ) : (
              <p className="pt-1 text-[11px] text-ink-secondary">
                Reads per-row event names (e.g., <span className="font-mono">Purchase</span>,{' '}
                <span className="font-mono">Lead</span>) from the mapped column.
              </p>
            )}
          </div>

          {/* Timezone Selection */}
          <div className="space-y-1.5 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="timezone-select" className="block text-xs font-semibold text-ink">
              Source Timezone (Explicit — Never Guessed)
            </label>
            <select
              id="timezone-select"
              value={config.timezone}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  timezone: e.target.value,
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="">— Require explicit offset in CSV or select timezone —</option>
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-ink-secondary">
              Used whenever timestamps have no UTC offset (like <span className="font-mono">2026-11-27 14:30:00</span>).
            </p>
          </div>

          {/* Date Format Interpretation */}
          <div className="space-y-1.5 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="date-format-select" className="block text-xs font-semibold text-ink">
              Date Format Interpretation
            </label>
            <select
              id="date-format-select"
              value={config.dateFormatPreference}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  dateFormatPreference: e.target.value as DateFormatPreference,
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="auto">Auto-detect unambiguous (flag ambiguous slash dates)</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD (ISO / Year-Month-Day)</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY (US Month/Day/Year)</option>
              <option value="DD/MM/YYYY">DD/MM/YYYY (Day/Month/Year)</option>
              <option value="UNIX_SECONDS">Unix Timestamp in Seconds (10 digits)</option>
              <option value="UNIX_MILLISECONDS">Unix Milliseconds (divide by 1000 → seconds)</option>
            </select>
            <p className="text-[11px] text-ink-secondary">
              Converts valid dates to 10-digit Unix seconds for <span className="font-mono">event_time</span>.
            </p>
          </div>

          {/* Default Phone Country Code */}
          <div className="space-y-1.5 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="phone-country-select" className="block text-xs font-semibold text-ink">
              Fallback Phone Country Code
            </label>
            <select
              id="phone-country-select"
              value={config.defaultPhoneCountryCode}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  defaultPhoneCountryCode: e.target.value,
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="">Require +country code in source phone cells</option>
              <option value="1">+1 (United States / Canada)</option>
              <option value="44">+44 (United Kingdom)</option>
              <option value="49">+49 (Germany)</option>
              <option value="33">+33 (France)</option>
              <option value="34">+34 (Spain)</option>
              <option value="39">+39 (Italy)</option>
              <option value="61">+61 (Australia)</option>
              <option value="91">+91 (India)</option>
              <option value="55">+55 (Brazil)</option>
              <option value="52">+52 (Mexico)</option>
            </select>
            <p className="text-[11px] text-ink-secondary">
              Applied only when local phone numbers omit a leading <span className="font-mono">+</span> prefix.
            </p>
          </div>

          {/* Duplicate & External ID Policy */}
          <div className="space-y-2 rounded-xl border border-line bg-surface-secondary p-3.5">
            <label htmlFor="duplicate-policy-select" className="block text-xs font-semibold text-ink">
              Duplicate Event ID Handling
            </label>
            <select
              id="duplicate-policy-select"
              value={config.duplicatePolicy}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  duplicatePolicy: e.target.value as DuplicatePolicy,
                }))
              }
              className="w-full rounded-[9px] border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-ink"
            >
              <option value="exclude_subsequent">
                Keep first row, exclude subsequent duplicate event_ids
              </option>
              <option value="flag_only">Keep all rows and flag duplicate event_ids with warnings</option>
            </select>

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-ink">
              <input
                type="checkbox"
                checked={config.hashExternalId}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    hashExternalId: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-line-strong text-brand"
              />
              <span>Hash external_id with SHA-256 (Meta recommended)</span>
            </label>
          </div>
        </div>
      </section>

      {/* Blocking Mapping Issues or Unconfirmed Token Suggestions */}
      {(mappingSummary.missingRequired.length > 0 ||
        mappingSummary.duplicateDestinations.length > 0) && (
        <div
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-surface p-4 text-xs text-danger-ink"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Complete required mapping configuration before validation</span>
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {mappingSummary.missingRequired.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
            {mappingSummary.duplicateDestinations.map((dup) => (
              <li key={dup.field}>
                Destination field <span className="font-mono font-semibold">{dup.field}</span> is
                mapped more than once ({dup.headers.join(', ')}). Map each Meta field at most once.
              </li>
            ))}
          </ul>
        </div>
      )}

      {mappingSummary.unconfirmedSuggestions.length > 0 && (
        <div className="rounded-xl border border-warning-line bg-warning-surface p-4 text-xs text-warning-ink">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Review {mappingSummary.unconfirmedSuggestions.length} suggested column match
              {mappingSummary.unconfirmedSuggestions.length === 1 ? '' : 'es'}
            </span>
          </div>
          <p className="mt-1">
            Uncertain or duplicate-header suggestions are never applied silently. Click{' '}
            <span className="font-semibold">Apply Suggestion</span> on any column below if you want
            to include it.
          </p>
        </div>
      )}

      {/* Column Mapping Table / Cards */}
      <section
        aria-label="Source column mappings"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6"
      >
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Source Columns → Meta Conversions API Fields
            </h2>
            <p className="text-xs text-ink-secondary">
              Sample values are automatically masked for privacy. Unmapped optional columns are
              safely omitted from the exported JSON payload.
            </p>
          </div>
          <span className="text-xs font-medium text-ink-secondary">
            {dataset.headers.length - mappingSummary.unmappedHeaders.length} of{' '}
            {dataset.headers.length} columns mapped
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-surface-secondary text-[11px] font-semibold tracking-wide text-ink-secondary uppercase">
                <th className="py-2.5 pr-3 pl-3">Source CSV Column</th>
                <th className="px-3 py-2.5">Meta Event Field</th>
                <th className="px-3 py-2.5">Status · Hashing Rule</th>
                <th className="py-2.5 pr-3 pl-3">Masked Sample Values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {suggestions.map((suggestion) => {
                const header = suggestion.sourceHeader;
                const currentTarget = config.columnMappings[header] ?? '';
                const fieldDef = currentTarget ? META_FIELD_MAP.get(currentTarget) : undefined;
                const isConflict = Boolean(currentTarget && duplicateFieldSet.has(currentTarget));
                const showSuggestionAction =
                  !currentTarget &&
                  suggestion.suggestedField &&
                  suggestion.requiresConfirmation;

                const canTogglePrehashed =
                  Boolean(currentTarget) &&
                  (HASH_REQUIRED_USER_FIELDS.has(currentTarget as MetaFieldKey) ||
                    currentTarget === 'external_id');

                return (
                  <tr
                    key={header}
                    className={isConflict ? 'bg-danger-surface/40' : 'hover:bg-surface-secondary/50'}
                  >
                    <td className="max-w-[220px] py-3.5 pr-3 pl-3 align-top">
                      <div className="min-w-0 space-y-1">
                        <p className="truncate font-mono text-xs font-semibold text-ink" title={header}>
                          {header}
                        </p>
                        <p className="text-[11px] leading-snug text-ink-secondary">
                          {suggestion.reason}
                        </p>
                        {showSuggestionAction && suggestion.suggestedField && (
                          <button
                            type="button"
                            onClick={() =>
                              handleConfirmSuggestion(header, suggestion.suggestedField!)
                            }
                            className="mt-1 inline-flex items-center gap-1 rounded-md border border-brand/30 bg-brand-subtle px-2 py-1 text-[11px] font-semibold text-brand hover:border-brand"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Apply Suggestion: {suggestion.suggestedField}</span>
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="min-w-[250px] px-3 py-3.5 align-top">
                      <label htmlFor={`map-col-${header}`} className="sr-only">
                        Map column {header}
                      </label>
                      <select
                        id={`map-col-${header}`}
                        aria-label={`Map column ${header}`}
                        value={currentTarget}
                        onChange={(e) => handleColumnTargetChange(header, e.target.value)}
                        className={`w-full rounded-[9px] border px-2.5 py-2 text-xs font-medium text-ink ${
                          isConflict
                            ? 'border-danger-ink bg-danger-surface'
                            : currentTarget
                              ? 'border-brand/50 bg-surface'
                              : 'border-line-strong bg-surface-secondary text-ink-secondary'
                        }`}
                      >
                        <option value="">— Do not import (omit column) —</option>
                        {CATEGORY_ORDER.map((cat) => (
                          <optgroup key={cat} label={CATEGORY_LABELS[cat]}>
                            {META_FIELD_DEFINITIONS.filter((d) => d.category === cat).map((def) => (
                              <option key={def.key} value={def.key}>
                                {def.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>

                      {canTogglePrehashed && (
                        <label className="mt-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-ink-secondary">
                          <input
                            type="checkbox"
                            checked={Boolean(config.alreadyHashedColumns[header])}
                            onChange={(e) =>
                              onUpdateConfig((prev) => ({
                                ...prev,
                                alreadyHashedColumns: {
                                  ...prev.alreadyHashedColumns,
                                  [header]: e.target.checked,
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 rounded border-line-strong text-brand"
                          />
                          <span>Source values are already SHA-256 hashed</span>
                        </label>
                      )}
                    </td>

                    <td className="px-3 py-3.5 align-top">
                      {isConflict ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-danger-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-danger-ink">
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          <span>Duplicate Mapping</span>
                        </span>
                      ) : fieldDef ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="inline-flex items-center gap-1 rounded-md border border-success-line bg-success-surface px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-success-ink">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>Mapped</span>
                            </span>
                            <span className="text-[11px] text-ink-muted" aria-hidden="true">
                              ·
                            </span>
                            <span className="rounded-md bg-neutral-surface px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-neutral-ink capitalize">
                              {fieldDef.requirementLevel}
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-secondary">
                            {fieldDef.hashPolicy === 'required_sha256'
                              ? 'Normalized + SHA-256 hashed'
                              : fieldDef.hashPolicy === 'recommended_sha256'
                                ? config.hashExternalId
                                  ? 'SHA-256 hashed (recommended)'
                                  : 'Kept unhashed per toggle'
                                : NEVER_HASH_USER_FIELDS.has(fieldDef.key)
                                  ? 'Preserved unhashed (Meta rule)'
                                  : 'Standard CAPI field'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <span className="inline-flex items-center gap-1 rounded-md bg-neutral-surface px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-neutral-ink">
                            <Info className="h-3 w-3" aria-hidden="true" />
                            <span>Unmapped (Optional)</span>
                          </span>
                          <p className="text-[11px] text-ink-secondary">
                            Ignored during export
                          </p>
                        </div>
                      )}
                    </td>

                    <td className="max-w-[240px] py-3.5 pr-3 pl-3 align-top">
                      {suggestion.sampleValuesMasked.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {suggestion.sampleValuesMasked.map((sample, sIdx) => (
                            <span
                              key={`${header}_sample_${sIdx}`}
                              className="max-w-full truncate rounded border border-line bg-surface-secondary px-2 py-0.5 font-mono text-[11px] text-ink-secondary"
                            >
                              {sample}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-ink-muted">No non-empty sample cells</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Row 1 Event Transformation Preview */}
      <section
        aria-label="Live row 1 event preview"
        className="rounded-[14px] border border-line bg-surface p-5 shadow-xs md:p-6"
      >
        <div className="mb-3 flex items-center gap-2">
          <Eye className="h-4 w-4 text-brand" aria-hidden="true" />
          <h2 className="text-base font-semibold text-ink">
            Live Row #1 Transformation Preview
          </h2>
        </div>
        <p className="mb-3 text-xs text-ink-secondary">
          Shows how the first row of your file converts into a Meta Conversions API server-event
          object under your current mapping and timezone settings.
        </p>

        {livePreviewEvent ? (
          <pre className="max-h-72 overflow-auto rounded-xl border border-line bg-surface-secondary p-4 font-mono text-xs leading-relaxed text-ink">
            {JSON.stringify(livePreviewEvent, null, 2)}
          </pre>
        ) : (
          <div className="rounded-xl border border-warning-line bg-warning-surface p-4 text-xs text-warning-ink">
            <p className="font-semibold">Row #1 currently has blocking issues under these settings:</p>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {livePreviewDiagnostics.length > 0 ? (
                livePreviewDiagnostics.map((msg, i) => <li key={i}>{msg}</li>)
              ) : (
                <li>Complete required field mappings above to preview the transformed event JSON.</li>
              )}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
};
