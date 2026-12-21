import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppFooter } from './components/AppFooter';
import { AuditOffer } from './components/AuditOffer';
import { AppHeader, type WorkflowStage } from './components/AppHeader';
import { ExportStage } from './components/ExportStage';
import { MappingStage } from './components/MappingStage';
import { UploadStage } from './components/UploadStage';
import { ValidateStage } from './components/ValidateStage';
import {
  createInitialPreflightConfig,
  evaluateMappingConfiguration,
  suggestColumnMappings,
} from './engine/columnMapper';
import { parseUploadedFile } from './engine/csvParser';
import {
  runDatasetValidation,
  terminateValidationWorker,
} from './engine/runValidationClient';
import {
  buildSampleCsvText,
  loadSampleDataset,
  type SamplePresetKey,
} from './engine/sampleDatasets';
import type {
  ParsedDataset,
  PreflightConfig,
  ValidationReport,
} from './engine/types';
import { triggerBrowserDownload } from './utils/download';

const DEFAULT_EMPTY_CONFIG: PreflightConfig = {
  columnMappings: {},
  confirmedUncertainHeaders: {},
  actionSourceMode: 'fixed',
  fixedActionSource: '',
  eventNameMode: 'fixed',
  fixedEventName: 'Purchase',
  dateFormatPreference: 'auto',
  timezone: '',
  defaultPhoneCountryCode: '',
  hashExternalId: true,
  alreadyHashedColumns: {},
  duplicatePolicy: 'exclude_subsequent',
};

export function App() {
  const [stage, setStage] = useState<WorkflowStage>('upload');
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [config, setConfig] = useState<PreflightConfig>(DEFAULT_EMPTY_CONFIG);
  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Clean up background worker on unmount
  useEffect(() => {
    return () => {
      terminateValidationWorker();
    };
  }, []);

  const suggestions = useMemo(() => {
    if (!dataset) return [];
    return suggestColumnMappings(dataset);
  }, [dataset]);

  const mappingSummary = useMemo(() => {
    if (!dataset) {
      return {
        missingRequired: [],
        duplicateDestinations: [],
        unconfirmedSuggestions: [],
        unmappedHeaders: [],
        canRunValidation: false,
      };
    }
    return evaluateMappingConfiguration(dataset, suggestions, config);
  }, [dataset, suggestions, config]);

  const applyNewDataset = useCallback((nextDataset: ParsedDataset) => {
    const nextSuggestions = suggestColumnMappings(nextDataset);
    const initialConfig = createInitialPreflightConfig(nextDataset, nextSuggestions);
    setDataset(nextDataset);
    setConfig(initialConfig);
    // Invalidate any stale validation report & exports immediately
    setValidationReport(null);
    setUploadError(null);
  }, []);

  const handleUploadFile = useCallback(
    async (file: File) => {
      setIsParsing(true);
      setUploadError(null);
      try {
        const parsed = await parseUploadedFile(file);
        applyNewDataset(parsed);
      } catch (err) {
        // Clear previous customer dataset on failed replacement to avoid confusion
        setDataset(null);
        setConfig(DEFAULT_EMPTY_CONFIG);
        setValidationReport(null);
        setUploadError(
          err instanceof Error
            ? err.message
            : 'Unable to parse file. Please upload a valid UTF-8 CSV or TSV file.'
        );
      } finally {
        setIsParsing(false);
      }
    },
    [applyNewDataset]
  );

  const handleLoadSample = useCallback(
    async (preset: SamplePresetKey, targetStage?: WorkflowStage) => {
      setUploadError(null);
      const sampleDs = loadSampleDataset(preset);
      const nextSuggestions = suggestColumnMappings(sampleDs);
      const initialConfig = createInitialPreflightConfig(sampleDs, nextSuggestions);
      setDataset(sampleDs);
      setConfig(initialConfig);
      setValidationReport(null);

      setIsValidating(true);
      try {
        const report = await runDatasetValidation(sampleDs, initialConfig, nextSuggestions);
        setValidationReport(report);
        setStage((prevStage) =>
          targetStage ?? (prevStage === 'validate' || prevStage === 'export' ? prevStage : 'map')
        );
      } finally {
        setIsValidating(false);
      }
    },
    []
  );

  const handleDownloadSampleCsv = useCallback(() => {
    const csv = buildSampleCsvText('mixed_diagnostic');
    triggerBrowserDownload(
      csv,
      'meta-event-preflight-sample-crm.csv',
      'text/csv;charset=utf-8'
    );
  }, []);

  const handleRemoveDataset = useCallback(() => {
    terminateValidationWorker();
    setDataset(null);
    setConfig(DEFAULT_EMPTY_CONFIG);
    setValidationReport(null);
    setUploadError(null);
    setStage('upload');
  }, []);

  const handleUpdateConfig = useCallback(
    (updater: (prev: PreflightConfig) => PreflightConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        return next;
      });
      // Immediately invalidate stale validation results when any mapping or setting changes
      setValidationReport(null);
    },
    []
  );

  const handleRunValidation = useCallback(async () => {
    if (!dataset) return;
    setIsValidating(true);
    try {
      const report = await runDatasetValidation(dataset, config, suggestions);
      setValidationReport(report);
      setStage('validate');
    } finally {
      setIsValidating(false);
    }
  }, [dataset, config, suggestions]);

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <AppHeader
        currentStage={stage}
        hasDataset={dataset !== null}
        hasValidationReport={validationReport !== null}
        onSelectStage={setStage}
      />

      <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 pt-6 md:px-6 md:pt-8">
        {dataset?.isSampleDataset && stage !== 'upload' && (
          <div
            role="region"
            aria-label="Sample dataset switcher"
            className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/25 bg-brand-subtle/70 px-4 py-2.5 text-xs"
          >
            <span className="font-medium text-ink">
              Exploring synthetic sample:{' '}
              <span className="font-mono font-semibold text-brand">{dataset.fileName}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleLoadSample('mixed_diagnostic')}
                className={`rounded-lg border px-2.5 py-1 font-semibold whitespace-nowrap transition ${
                  dataset.id.includes('mixed_diagnostic')
                    ? 'border-brand bg-brand text-white'
                    : 'border-line-strong bg-surface text-ink hover:border-brand'
                }`}
              >
                Diagnostic Sample (8 rows)
              </button>
              <button
                type="button"
                onClick={() => handleLoadSample('clean_pos_batch')}
                className={`rounded-lg border px-2.5 py-1 font-semibold whitespace-nowrap transition ${
                  dataset.id.includes('clean_pos_batch')
                    ? 'border-brand bg-brand text-white'
                    : 'border-line-strong bg-surface text-ink hover:border-brand'
                }`}
              >
                Clean POS Sample (4 rows)
              </button>
            </div>
          </div>
        )}

        {stage === 'upload' && (
          <UploadStage
            dataset={dataset}
            isParsing={isParsing}
            uploadError={uploadError}
            onUploadFile={handleUploadFile}
            onLoadSample={handleLoadSample}
            onDownloadSampleCsv={handleDownloadSampleCsv}
            onRemoveDataset={handleRemoveDataset}
            onContinueToMapping={() => setStage('map')}
          />
        )}

        {stage === 'map' && dataset && (
          <MappingStage
            dataset={dataset}
            suggestions={suggestions}
            config={config}
            mappingSummary={mappingSummary}
            isValidating={isValidating}
            onUpdateConfig={handleUpdateConfig}
            onBackToUpload={() => setStage('upload')}
            onRunValidation={handleRunValidation}
          />
        )}

        {stage === 'validate' && dataset && validationReport && (
          <ValidateStage
            report={validationReport}
            onBackToMapping={() => setStage('map')}
            onContinueToExport={() => setStage('export')}
          />
        )}

        {stage === 'export' && dataset && validationReport && (
          <ExportStage
            dataset={dataset}
            config={config}
            report={validationReport}
            onBackToValidation={() => setStage('validate')}
            onStartNewImport={handleRemoveDataset}
          />
        )}

        <AuditOffer />
      </main>

      <AppFooter />
    </div>
  );
}

export default App;
