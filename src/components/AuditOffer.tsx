import React from 'react';
import { Check, ClipboardCheck, ExternalLink } from 'lucide-react';

const TEARDOWN_URL =
  'https://github.com/tanvirsami11/meta-event-preflight/issues/new?title=' +
  encodeURIComponent('Free 1-page conversion-upload teardown') +
  '&body=' +
  encodeURIComponent(
    [
      'I would like a free 1-page teardown of my conversion upload (Meta, Google Ads, or both).',
      '',
      '- Platforms (Meta / Google Ads / both):',
      '- Source system (CRM/POS/other):',
      '- Approximate rows per export:',
      '- How often you send events:',
      '- What is going wrong (rejections, duplicates, matching, unsure):',
      '',
      'Please do not paste real customer data here. Share your checker report or export structure only; we will agree a secure transfer method before any real data.',
    ].join('\n')
  );

const DELIVERABLES = [
  'Upload-ready Meta + Google files',
  'Plain-English error report',
  'Quarantine file — nothing silently dropped',
  'Capture checklist for next time',
];

export const AuditOffer: React.FC = () => {
  return (
    <section
      aria-labelledby="audit-offer-heading"
      className="mt-10 overflow-hidden rounded-[18px] border border-[#DCE9E4] bg-white shadow-[0_18px_45px_-24px_rgba(14,124,107,0.35)]"
    >
      <div className="bg-[#0E7C6B] px-5 py-5 text-white md:px-7">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-wide">
          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
          <span>Conversion-upload audit</span>
        </div>
        <h2 id="audit-offer-heading" className="mt-2 max-w-[640px] text-xl font-semibold leading-snug md:text-2xl">
          Your offline conversions, checked before Meta and Google reject them.
        </h2>
        <p className="mt-2 max-w-[640px] text-sm leading-relaxed text-white/85">
          For small agencies and freelancers: we check your CRM export against both platforms&rsquo;
          rules, fix what&rsquo;s mechanical, and return upload-ready files within 48 hours.
        </p>
      </div>

      <div className="grid gap-6 px-5 py-6 md:grid-cols-[1fr_auto] md:px-7">
        <div>
          <ul className="grid gap-2 text-sm text-ink-secondary sm:grid-cols-2">
            {DELIVERABLES.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7C6B]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-ink-muted">
            Freshness windows, hashing, duplicate event IDs, GCLID corruption, timezone and
            action_source checked. White-label report option for agencies. Not affiliated with
            Meta or Google; local validation does not guarantee acceptance, matching or
            attribution. No customer data needed for the free teardown.
          </p>
        </div>

        <div className="flex shrink-0 flex-col rounded-[14px] bg-[#CFF3E6]/60 px-5 py-4 md:min-w-[220px]">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#0E7C6B]">
            Founding — first 5 agencies
          </span>
          <span className="mt-1 text-3xl font-bold text-[#0B2E2A]">$149</span>
          <span className="text-sm text-ink-secondary">Standard $299 · 48 hours</span>
          <a
            href={TEARDOWN_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0E7C6B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0B2E2A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2FBF9B]"
          >
            <span>Get free 1-page teardown</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
          <span className="mt-2 text-center text-xs text-ink-muted">
            Free checkers above stay free and browser-local.
          </span>
        </div>
      </div>
    </section>
  );
};
