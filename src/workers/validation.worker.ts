import { validateDataset } from '../engine/validator';
import type {
  MappingSuggestion,
  ParsedDataset,
  PreflightConfig,
  ValidationReport,
} from '../engine/types';

export interface ValidationWorkerRequest {
  requestId: number;
  dataset: ParsedDataset;
  config: PreflightConfig;
  suggestions: MappingSuggestion[];
}

export interface ValidationWorkerResponse {
  requestId: number;
  ok: boolean;
  report?: ValidationReport;
  error?: string;
}

self.onmessage = async (event: MessageEvent<ValidationWorkerRequest>) => {
  const { requestId, dataset, config, suggestions } = event.data;
  try {
    const report = await validateDataset(dataset, config, suggestions);
    const response: ValidationWorkerResponse = {
      requestId,
      ok: true,
      report,
    };
    self.postMessage(response);
  } catch (err) {
    const response: ValidationWorkerResponse = {
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Validation worker error',
    };
    self.postMessage(response);
  }
};
