# Meta Event Preflight

**Prepare and validate your CRM conversion data before sending it to Meta.**

Meta Event Preflight is a privacy-first, browser-based utility that transforms CRM, POS, and offline sales CSV or TSV exports into validated, SHA-256 normalized **Meta Conversions API (`v25.0`)** server-event JSON payloads (`{"data": [...]}`).

It catches missing fields, unrecognized or timezone-ambiguous timestamps, missing phone country codes, invalid currency/value pairs, and duplicate `event_id` records before you submit offline or non-web conversions to Meta.

---

## Intended Users

- Digital marketers and Meta Ads operators importing offline or CRM conversions
- Performance marketing agencies auditing client CRM exports
- CRM and RevOps specialists preparing POS, phone, chat, or lifecycle stage events
- Small businesses validating sales exports without writing custom hashing scripts

---

## Core Features

1. **Byte-Level CSV & TSV File Inspection**
   - Supports UTF-8 and UTF-8 with BOM `.csv` and `.tsv` files up to 15 MB / 50,000 rows.
   - Rejects binary files (`.xlsx`/ZIP, Avro, NUL bytes) and unsupported UTF-16LE/BE encodings before string parsing.
   - Preserves leading zeros (such as `02138` postal codes), international Unicode names, quoted commas, and multiline quoted values.
   - Reports duplicate headers, empty headers, inconsistent row widths, and malformed CSV quotes with source line numbers.

2. **Token-Boundary Column Mapping & Explicit Event Settings**
   - Suggests destination fields using token-boundary matching (`_${token}_`) rather than unsafe substring matching.
   - Requires explicit user confirmation for uncertain or ambiguous header matches.
   - Supports all documented non-web `action_source` values (`physical_store`, `phone_call`, `system_generated`, `email`, `chat`, `business_messaging`, `app`, `other`) and never silently assumes `website`.
   - Provides a live Row #1 transformation preview as mappings and settings change.

3. **Zero-Guesswork Timestamp & Timezone Conversion**
   - Converts valid timestamps to 10-digit Unix seconds (`event_time`).
   - Never guesses timezones when source dates omit UTC offsets, and never guesses `MM/DD/YYYY` vs `DD/MM/YYYY` when slash dates are ambiguous.
   - Distinguishes 10-digit Unix seconds from 13-digit milliseconds, blocks future-dated events, and blocks events older than 7 days (`> 604,800` seconds) across all `action_source` values so a single stale record cannot cause Meta to reject an entire `/events` batch — while surfacing separate 62-day upload/attribution timing context strictly for `physical_store` events.

4. **Meta-Spec Normalization & Browser SHA-256 Hashing**
   - Normalizes and hashes required `user_data` identifiers (`em`, `ph`, `fn`, `ln`, `ge`, `db`, `ct`, `st`, `zp`, `country`) and recommended `external_id` in browser memory via the Web Crypto API (`crypto.subtle.digest`).
   - Prevents double-hashing of existing 64-character hexadecimal SHA-256 digests and supports per-column pre-hashed flags.
   - Preserves non-hashable parameters (`lead_id`, `fbc`, `fbp`, `client_ip_address`, `client_user_agent`, `subscription_id`, `fb_login_id`, `madid`) unhashed, maintaining case sensitivity on `fbc`.

5. **Row-Level Diagnostics & Dual Exports**
   - Separates blocking errors from quality warnings with plain-English explanations and recommended fixes.
   - Detects duplicate `event_id` records (keeping the primary occurrence and excluding or flagging subsequent duplicates per user policy).
   - Exports a clean Meta CAPI server-event JSON request body (`{"data": [...]}`) alongside PII-masked Excluded Rows CSV and Validation Report CSV/JSON files.

---

## Four-Stage Workflow

1. **Upload** — Drop a CRM/POS `.csv` or `.tsv` file (or load one of the built-in synthetic sample datasets) and inspect format, encoding, row/column counts, and structural warnings.
2. **Map Fields** — Match source columns to Meta `event_name`, `event_time`, `action_source`, `user_data`, and `custom_data` fields, and select an explicit timezone and phone country-code policy.
3. **Validate** — Review summary readiness metrics, filter by Valid / Warnings / Blocking Errors / Duplicates / Excluded, and open the slide-over diagnostic drawer for any row.
4. **Export** — Preview, copy, or download the prepared `{"data": [...]}` CAPI JSON payload and download PII-masked remediation reports for excluded rows.

---

## Local Development

### Prerequisites
- Node.js 20+ (tested on Node.js 24)
- npm 10+

### Commands

```bash
# Install dependencies
npm install

# Start local Vite development server
npm run dev

# Run TypeScript check
npm run typecheck

# Run Vitest unit & React Testing Library component suites
npm test

# Build production bundle & Web Worker
npm run build

# Run Playwright Chromium E2E, responsive, and privacy QA against vite preview
npm run test:e2e
```

---

## Privacy & Security Model

- **Local In-Memory Processing:** Uploaded files, raw customer identifiers, normalized values, and SHA-256 hashes are processed strictly inside browser memory (and a local Web Worker for batches of 500+ rows).
- **Zero Customer Data Transmission:** File contents and customer identifiers are never uploaded to an application server, never logged to `console`, and never persisted to `localStorage`, `sessionStorage`, or `IndexedDB`.
- **Redacted Diagnostics:** Diagnostic tables, drawers, and exported error/excluded CSV and JSON reports mask sensitive customer identifiers (`email`, `phone`, `external_id`, `event_id`, `lead_id`, postal codes).
- **Analytics Distinction:** When deployed on Cloudflare Pages, Cloudflare Web Analytics may collect aggregate page-visit and performance metrics without accessing uploaded files or form fields.
- **No Legal Compliance Guarantee:** SHA-256 hashing prepares identifiers technically for Meta Conversions API formatting requirements and does not by itself establish user consent or legal compliance.

---

## Known Limitations

- **No Direct Meta API Upload or OAuth:** By design, this utility prepares and validates the CAPI JSON request body locally; it does not store Meta access tokens, connect to Datasets/Pixels, or transmit events to `graph.facebook.com`.
- **Offline / Non-Web Focus:** Primary workflow targets offline and non-web `action_source` values. Website pixel events (`action_source: "website"`), which require `event_source_url` and `client_user_agent`, are flagged as outside scope.
- **Browser Memory Guardrails:** Uploads are capped at 15 MB and 50,000 rows per batch to maintain responsive client-side memory usage.
- **No Acceptance Guarantee:** Passing local preflight validation confirms structural and formatting readiness against Meta Conversions API `v25.0` rules reviewed on `2026-11-29`, but does not guarantee that Meta will accept, match, or attribute an event.

---

## Non-Affiliation Disclaimer

Meta Event Preflight is an independent marketing data preparation utility and is not affiliated with, endorsed by, or sponsored by Meta Platforms, Inc.

---

## For AI agents — free MCP + REST endpoint

Meta Event Preflight is also a free remote **MCP server** (Streamable HTTP, stateless, no account or API key), so an AI agent can validate an offline-conversion CSV before uploading it to Meta:

- MCP endpoint: `https://meta.danubeledger.com/mcp`
  - `validate_meta_events_csv` — validate CSV/TSV text (max 500 rows / 100 KB per call); returns `export_ready`, row counts, the column mapping used, and masked row-level diagnostics with fixes.
  - `get_meta_event_requirements` — the rules for a valid offline event; no input, no customer data.
- REST twin: `POST https://meta.danubeledger.com/api/validate` with the same JSON arguments.
- Docs: https://meta.danubeledger.com/agent.html

```json
{ "mcpServers": { "meta-event-preflight": { "url": "https://meta.danubeledger.com/mcp" } } }
```

Privacy: the agent endpoint is stateless — input is processed in memory only, never stored or logged, and identifier values are masked in diagnostics. If your policy forbids sending customer data to a third party, use the web tool instead; it runs entirely in the browser.
