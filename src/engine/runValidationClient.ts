import { META_SPEC_REFERENCE } from './metaSpec';
import type {
  MappingSuggestion,
  ParsedDataset,
  PreflightConfig,
  ValidationReport,
} from './types';
import { validateDataset } from './validator';
import type {
  ValidationWorkerRequest,
  ValidationWorkerResponse,
} from '../workers/validation.worker';

let sharedWorker: Worker | null = null;
let nextRequestId = 1;

function canUseModuleWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !/jsdom/i.test(navigator.userAgent)
  );
}

export function terminateValidationWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

export async function runDatasetValidation(
  dataset: ParsedDataset,
  config: PreflightConfig,
  suggestions: MappingSuggestion[]
): Promise<ValidationReport> {
  if (
    dataset.rows.length < META_SPEC_REFERENCE.workerThresholdRows ||
    !canUseModuleWorker()
  ) {
    return validateDataset(dataset, config, suggestions);
  }

  try {
    if (!sharedWorker) {
      sharedWorker = new Worker(
        new URL('../workers/validation.worker.ts', import.meta.url),
        { type: 'module' }
      );
    }

    const worker = sharedWorker;
    const requestId = nextRequestId++;

    return await new Promise<ValidationReport>((resolve, reject) => {
      const handleMessage = (ev: MessageEvent<ValidationWorkerResponse>) => {
        if (ev.data.requestId !== requestId) return;
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);

        if (ev.data.ok && ev.data.report) {
          resolve(ev.data.report);
        } else {
          reject(new Error(ev.data.error ?? 'Worker validation failed'));
        }
      };

      const handleError = (err: ErrorEvent) => {
        worker.removeEventListener('message', handleMessage);
        worker.removeEventListener('error', handleError);
        terminateValidationWorker();
        reject(new Error(err.message || 'Worker execution error'));
      };

      worker.addEventListener('message', handleMessage);
      worker.addEventListener('error', handleError);

      const payload: ValidationWorkerRequest = {
        requestId,
        dataset,
        config,
        suggestions,
      };
      worker.postMessage(payload);
    });
  } catch {
    // Graceful fallback to main thread if worker instantiation fails
    return validateDataset(dataset, config, suggestions);
  }
}
