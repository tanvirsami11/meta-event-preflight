import React from 'react';
import { Lock, ExternalLink } from 'lucide-react';
import { META_SPEC_REFERENCE } from '../engine/metaSpec';

export const AppFooter: React.FC = () => {
  return (
    <footer className="mt-12 border-t border-line bg-surface">
      <div className="mx-auto max-w-[1180px] px-4 py-8 md:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Lock className="h-4 w-4 text-brand" aria-hidden="true" />
              <span>Browser-Local Customer Data Processing</span>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Uploaded CSV/TSV files, customer identifiers, normalized values, and SHA-256 hashes are
              processed strictly in browser memory. File contents are never uploaded to an application
              server, written to browser storage (localStorage or IndexedDB), or sent to Meta. When
              hosted on Cloudflare Pages, Cloudflare Web Analytics may collect aggregate page-visit
              and performance metrics without accessing uploaded files or form inputs.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">
              Specification Context &amp; Non-Affiliation
            </p>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Validation rules target the Meta Conversions API server-event specification (
              <span className="font-mono">{META_SPEC_REFERENCE.apiVersionReviewed}</span>, reviewed{' '}
              {META_SPEC_REFERENCE.reviewedDate}) rather than the deprecated Offline Conversions API.
              SHA-256 hashing prepares identifiers technically and does not establish legal consent or
              guarantee event attribution. Meta Event Preflight is an independent utility and is not
              affiliated with, endorsed by, or sponsored by Meta Platforms, Inc.
            </p>
            <div className="pt-1">
              <a
                href={META_SPEC_REFERENCE.primaryDocsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:text-brand-hover hover:underline"
              >
                <span>Official Meta Conversions API Documentation</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
