import { describe, expect, it } from 'vitest';
import {
  createInitialPreflightConfig,
  evaluateMappingConfiguration,
  suggestColumnMappings,
  tokenizeHeader,
} from '../engine/columnMapper';
import { parseDelimitedText } from '../engine/csvParser';
import {
  DEFAULT_PRODUCTION_SITE_URL,
  isPreviewDeploymentBranch,
  resolveCanonicalSiteUrl,
} from '../utils/canonicalUrl';

describe('Canonical URL Resolution & Preview Guards', () => {
  it('normalizes Cloudflare preview hash URLs on main/master to stable production canonical', () => {
    expect(
      resolveCanonicalSiteUrl({
        CF_PAGES_BRANCH: 'main',
        CF_PAGES_URL: 'https://8f9a1b2c.meta-event-preflight.pages.dev/',
        PRODUCTION_SITE_URL: DEFAULT_PRODUCTION_SITE_URL,
      })
    ).toBe('https://meta-event-preflight.pages.dev');

    expect(isPreviewDeploymentBranch('main')).toBe(false);
    expect(isPreviewDeploymentBranch('master')).toBe(false);
    expect(isPreviewDeploymentBranch('')).toBe(false);
  });

  it('preserves preview URL on non-production branches without promoting preview hash to production', () => {
    expect(
      resolveCanonicalSiteUrl({
        CF_PAGES_BRANCH: 'feat/test-branch',
        CF_PAGES_URL: 'https://8f9a1b2c.meta-event-preflight.pages.dev',
        PRODUCTION_SITE_URL: DEFAULT_PRODUCTION_SITE_URL,
      })
    ).toBe('https://8f9a1b2c.meta-event-preflight.pages.dev');

    expect(isPreviewDeploymentBranch('feat/test-branch')).toBe(true);
  });

  it('falls back to default production URL in local builds and respects explicit VITE_SITE_URL', () => {
    expect(resolveCanonicalSiteUrl({})).toBe('https://meta-event-preflight.pages.dev');
    expect(
      resolveCanonicalSiteUrl({
        VITE_SITE_URL: 'https://custom-preflight.example.com///',
      })
    ).toBe('https://custom-preflight.example.com');
  });
});

describe('Token-Boundary Column Mapping Engine', () => {
  it('tokenizes camelCase and snake_case headers on clean boundaries', () => {
    expect(tokenizeHeader('customerFirstName').paddedTokens).toBe('_customer_first_name_');
    expect(tokenizeHeader('Order-Currency_Code').paddedTokens).toBe('_order_currency_code_');
  });

  it('never maps unrelated headers via loose substring matches (e.g., hotel_name != tel, blackmail != email, concurrency != currency)', () => {
    const csv = [
      'hotel_name,blackmail_flag,concurrency_limit,internal_notes',
      'Grand Hotel,false,5,VIP',
    ].join('\n');
    const ds = parseDelimitedText(csv, {
      fileName: 'substrings.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });

    const suggestions = suggestColumnMappings(ds);
    for (const s of suggestions) {
      expect(s.suggestedField).toBeNull();
      expect(s.confidence).toBe('unmapped');
    }
  });

  it('distinguishes exact auto-mappings from token-boundary suggestions requiring confirmation and ambiguous multi-field matches', () => {
    const csv = [
      'email,event_time,primary_phone_ext,order_currency_amount',
      'user@company.example,2026-11-28T12:00:00Z,+15550101234,120',
    ].join('\n');
    const ds = parseDelimitedText(csv, {
      fileName: 'mixed-headers.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });

    const suggestions = suggestColumnMappings(ds);
    const byHeader = Object.fromEntries(suggestions.map((s) => [s.sourceHeader, s]));

    expect(byHeader.email.confidence).toBe('exact');
    expect(byHeader.email.requiresConfirmation).toBe(false);

    // `primary_phone_ext` matches `_phone_` token boundary -> requires user confirmation
    expect(byHeader.primary_phone_ext.suggestedField).toBe('ph');
    expect(byHeader.primary_phone_ext.confidence).toBe('token');
    expect(byHeader.primary_phone_ext.requiresConfirmation).toBe(true);

    // `order_currency_amount` matches both `value` (`_amount_`) and `currency` (`_currency_`) -> ambiguous
    expect(byHeader.order_currency_amount.confidence).toBe('ambiguous');
    expect(byHeader.order_currency_amount.requiresConfirmation).toBe(true);
    expect(byHeader.order_currency_amount.candidateFields).toEqual(
      expect.arrayContaining(['value', 'currency'])
    );

    // Initial config auto-populates exact matches ONLY, leaving uncertain suggestions unmapped until confirmed
    const config = createInitialPreflightConfig(ds, suggestions);
    expect(config.columnMappings.email).toBe('em');
    expect(config.columnMappings.event_time).toBe('event_time');
    expect(config.columnMappings.primary_phone_ext).toBe('');
    expect(config.columnMappings.order_currency_amount).toBe('');
  });

  it('detects missing required fields and duplicate destination conflicts', () => {
    const csv = [
      'work_email,backup_email,sale_date',
      'a@work.example,b@home.example,2026-11-28T12:00:00Z',
    ].join('\n');
    const ds = parseDelimitedText(csv, {
      fileName: 'conflicts.csv',
      fileSizeBytes: csv.length,
      hasUtf8Bom: false,
    });
    const suggestions = suggestColumnMappings(ds);
    const config = createInitialPreflightConfig(ds, suggestions);

    // Initially `fixedActionSource` is empty on non-sample uploads -> blocks validation until chosen!
    const initialEval = evaluateMappingConfiguration(ds, suggestions, config);
    expect(initialEval.canRunValidation).toBe(false);
    expect(initialEval.missingRequired.some((m) => m.includes('Action Source'))).toBe(true);

    // Map both email columns to `em` -> duplicate destination conflict
    config.fixedActionSource = 'physical_store';
    config.columnMappings.work_email = 'em';
    config.columnMappings.backup_email = 'em';

    const conflictEval = evaluateMappingConfiguration(ds, suggestions, config);
    expect(conflictEval.canRunValidation).toBe(false);
    expect(conflictEval.duplicateDestinations).toEqual([
      { field: 'em', headers: ['work_email', 'backup_email'] },
    ]);
  });
});
