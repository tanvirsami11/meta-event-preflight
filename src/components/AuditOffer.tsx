import React from 'react';
import { ClipboardCheck, Download, ExternalLink } from 'lucide-react';

const AUDIT_ISSUE_URL =
  'https://github.com/tanvirsami11/meta-event-preflight/issues/new?title=' +
  encodeURIComponent('Paid CSV audit request') +
  '&body=' +
  encodeURIComponent(
    [
      'I would like a paid conversion-upload audit (Meta, Google Ads, or both).',
      '',
      '- Platforms (Meta / Google Ads / both):',
      '- Source system (CRM/POS/other):',
      '- Approximate rows per export:',
      '- How often you send events:',
      '- What is going wrong (rejections, duplicates, matching, unsure):',
      '',
      'Please do not paste real customer data in this issue. We will agree a secure transfer method first.',
    ].join('\n')
  );

export const AuditOffer: React.FC = () => {
  return (
    <section
      aria-labelledby="audit-offer-heading"
      className="mt-10 rounded-[14px] border border-brand/25 bg-brand-subtle/60 px-5 py-6 md:px-7"
    >
      <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="max-w-[640px] space-y-2">
          <div className="flex items-center gap-2 text-base font-semibold text-ink">
            <ClipboardCheck className="h-5 w-5 text-brand" aria-hidden="true" />
            <h2 id="audit-offer-heading">Want your export checked and fixed for you?</h2>
          </div>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Paid conversion-upload audit for agencies and operators, covering Meta Conversions API
            and Google Ads offline/enhanced conversions: send your export structure or validation
            report and get back upload-ready files plus a plain-English error report within 48
            hours. <strong className="text-ink">$49 launch price</strong> (standard $99). No real
            customer data changes hands until we agree a secure transfer method.
          </p>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Prefer to do it yourself? Start from the free template and guides below — the validator
            above stays free and browser-local.
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-2.5">
          <a
            href={AUDIT_ISSUE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-[9px] bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover"
          >
            <span>Request a CSV audit</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <a
            href="/sample-offline-conversions.csv"
            download
            className="inline-flex items-center justify-center gap-1.5 rounded-[9px] border border-brand bg-surface px-4 py-2.5 text-sm font-semibold text-brand transition hover:bg-brand-subtle"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download sample CSV template</span>
          </a>
        </div>
      </div>
    </section>
  );
};
