# PROJECT_CONTEXT — Meta Event Preflight

## 1. Product Identity
- **Product Name:** Meta Event Preflight (Portfolio Product #4)
- **Workspace Path:** `C:\Users\Lenovo\Projects\MetaEventPreflight`
- **Proposed GitHub Repository:** `meta-event-preflight`
- **Proposed Cloudflare Pages Project:** `meta-event-preflight`
- **Production Canonical URL:** `https://meta-event-preflight.pages.dev/`
- **Core Promise:** Prepare and validate CRM, POS, and offline conversion CSV/TSV exports into Meta Conversions API (`v25.0`) server-event JSON payloads locally in the browser before submission.

## 2. Technology Stack & Design System
- **Framework & Language:** React 19, TypeScript 5.7 (`strict: true`), Vite 6
- **Styling & Icons:** Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React (`lucide-react`)
- **Domain Parsing:** `papaparse` (`dynamicTyping: false` to preserve string representations and leading zeros) + ES Module Web Worker (`src/workers/validation.worker.ts`) for batches `>= 500` rows
- **Design System:** Precision Utility Light (`--bg-page: #F5F7FB`, `--brand-primary: #3157D5`, `1180px` max container width, zero external font CDNs)
- **Testing:** Vitest 3 + React Testing Library (`jsdom` + Node `webcrypto`), Playwright Chromium (`@playwright/test`)

## 3. Folder & Module Structure
```text
MetaEventPreflight/
├── e2e/
│   └── preflight.spec.ts           # Chromium E2E, Worker >=500 rows, 5-viewport overflow, 0-leak PII audit
├── public/
│   ├── _headers                    # Cloudflare Pages security headers
│   ├── favicon.svg                 # Original geometric brand SVG mark
│   ├── robots.txt                  # Production robots & sitemap reference
│   └── sitemap.xml                 # Canonical production sitemap
├── src/
│   ├── components/
│   │   ├── AppHeader.tsx           # Brand header & 4-stage progress navigation
│   │   ├── UploadStage.tsx         # Drag-and-drop upload, byte/encoding summary, sample presets
│   │   ├── MappingStage.tsx        # Explicit action_source/timezone settings, column mapper, live Row #1 JSON preview
│   │   ├── ValidateStage.tsx       # Summary metrics, filter tabs, search, paginated results table
│   │   ├── RowDetailDrawer.tsx     # Accessible slide-over row diagnostics & masked field trace
│   │   ├── ExportStage.tsx         # CAPI JSON preview/copy/download & masked CSV/JSON error reports
│   │   └── AppFooter.tsx           # Honest local-processing, analytics, & non-affiliation notice
│   ├── engine/                     # 100% React-independent pure TypeScript processing engine
│   │   ├── metaSpec.ts             # Meta CAPI v25.0 field definitions, currencies, ISO countries, US states
│   │   ├── types.ts                # Strict domain data models
│   │   ├── byteGuard.ts            # Leading-byte UTF-16LE/BE, XLSX/ZIP, Avro, NUL, and UTF-8 BOM guard
│   │   ├── csvParser.ts            # CSV/TSV delimiter detection, quote/width checks, duplicate header handling
│   │   ├── redaction.ts            # Centralized PII masking for UI diagnostics & exported remediation reports
│   │   ├── normalizer.ts           # Field-specific Meta normalization & Web Crypto SHA-256 hashing
│   │   ├── timestampParser.ts      # Zero-guesswork IANA timezone & date-order conversion to Unix seconds
│   │   ├── columnMapper.ts         # Token-boundary (`_${tok}_`) header suggestion & conflict validator
│   │   ├── validator.ts            # Row-level CAPI event builder, Purchase rules, duplicate event_id policy
│   │   ├── exporters.ts            # {"data": [...]} JSON & PII-masked CSV/JSON report serializers
│   │   ├── sampleDatasets.ts       # Built-in synthetic Diagnostic (8 rows) & Clean POS (4 rows) samples
│   │   └── runValidationClient.ts  # Web Worker dispatcher (>=500 rows) with main-thread fallback
│   ├── workers/
│   │   └── validation.worker.ts    # Background validation & SHA-256 hashing worker
│   ├── utils/
│   │   ├── canonicalUrl.ts         # Preview-hash-safe canonical URL resolver & robots guard
│   │   └── download.ts             # Client-side Blob download helpers
│   ├── test/                       # Vitest unit & RTL workflow suites (5 files, 31 tests)
│   ├── styles/index.css            # Tailwind v4 @theme tokens
│   ├── App.tsx                     # Root 4-stage workflow controller & stale-state invalidation
│   └── main.tsx                    # React 19 entry point
├── index.html                      # SEO metadata, Open Graph, JSON-LD WebApplication schema
├── playwright.config.ts            # Playwright Chromium preview configuration
└── vite.config.ts                  # Vite + Tailwind v4 + build-time canonical/robots HTML transform
```

## 4. Official Meta Conversions API Reference & Validation Rules
- **Reviewed Documentation:**
  - `https://developers.facebook.com/docs/marketing-api/conversions-api/`
  - `https://developers.facebook.com/documentation/ads-commerce/conversions-api/offline-events`
  - `https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/v25.0/`
- **Date Reviewed:** `2026-11-29` (`v25.0` server-event schema)
- **Deprecated API Exclusion:** Legacy Offline Conversions API (`/{offline_conversion_data_set_id}/events`) and `match_keys` are intentionally not implemented.
- **Action Sources:** Supports `physical_store`, `phone_call`, `system_generated`, `email`, `chat`, `business_messaging`, `app`, and `other`. Never defaults silently to `website`; flags `website` rows as out-of-scope because `event_source_url` and `client_user_agent` are required for web events.
- **Customer Data Hashing:**
  - Normalized & SHA-256 hashed (`64`-char lowercase hex, wrapped in JSON single-element arrays per CAPI server-event conventions): `em`, `ph`, `fn`, `ln`, `ge`, `db`, `ct`, `st`, `zp`, `country`, and `external_id` (recommended toggle on by default).
  - Never hashed: `lead_id`, `fbc` (case-sensitive preserved), `fbp`, `client_ip_address`, `client_user_agent`, `subscription_id`, `fb_login_id`, `madid`.
  - Prevents accidental double-hashing of existing 64-char hex strings.
- **Timestamps & Freshness Rejection:** Converts unambiguous dates + explicit timezone to 10-digit Unix seconds; rejects 13-digit milliseconds unless `UNIX_MILLISECONDS` is explicitly selected; blocks future timestamps; treats events older than `7` days (`> 604,800`s) as blocking validation errors excluded from valid CAPI JSON exports across every `action_source` (preventing whole-batch CAPI request rejection), while surfacing separate `62`-day offline upload/attribution timing guidance strictly when `action_source === "physical_store"`.

## 5. Privacy & Security Posture
- Zero server uploads of customer CSV/TSV files or identifiers.
- Zero persistence in `localStorage`, `sessionStorage`, or `IndexedDB`.
- Zero raw PII in `console` logs, UI diagnostic tables/drawers, or exported error CSV/JSON reports.
- Factual distinction between local browser data processing and aggregate Cloudflare Web Analytics page metrics when deployed.

## 6. Verification & Git State
- **Unit & Component Suite (`npm test`):** Verified — 5 test files, 31 tests passing (`0` failures), including byte-level UTF-16/XLSX/Avro/BOM checks, 7-day boundary and `physical_store` 62-day scoping regression checks, and a 2,600-row synthetic batch test.
- **Production Build (`npm run build`):** Verified — TypeScript `tsc -b` + Vite 6 bundle + ES module Web Worker compile cleanly.
- **Security Audit (`npm audit --omit=dev`):** Verified — `0` production dependency vulnerabilities.
- **Playwright Chromium QA (`npm run test:e2e`):** Verified — 5 end-to-end suites passing across `1440`, `1024`, `768`, `390`, and `375` px viewports, 525-row Web Worker execution, downloaded JSON/CSV round-trip parsing, and 0-leak PII canary scan.
- **Deployment State:** Local MVP complete and committed locally on `main` (implementation commit `7e4476da4ce4c1250c39c3bac0db177bca63ce3b`). External GitHub push and Cloudflare Pages deployment await explicit user approval.

## 7. Exact Next Steps (Requires Explicit User Approval)
1. Create or confirm empty remote GitHub repository `meta-event-preflight`, verify `git ls-remote origin` has no conflicting commits, and push `main`.
2. Connect or deploy `meta-event-preflight` on Cloudflare Pages (`npm run build`, output directory `dist`), verify deployment status via read-only Cloudflare MCP, and run post-deployment live QA (`mini-saas-live-qa`) once approved.
