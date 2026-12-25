export interface CanonicalEnvInput {
  VITE_SITE_URL?: string;
  CF_PAGES_URL?: string;
  CF_PAGES_BRANCH?: string;
  PRODUCTION_SITE_URL?: string;
}

export const DEFAULT_PRODUCTION_SITE_URL = 'https://meta.danubeledger.com';

const PRODUCTION_BRANCHES = new Set(['main', 'master']);

export function isPreviewDeploymentBranch(branch?: string): boolean {
  const normalized = (branch ?? '').trim();
  return normalized.length > 0 && !PRODUCTION_BRANCHES.has(normalized);
}

export function resolveCanonicalSiteUrl(env: CanonicalEnvInput): string {
  const explicit = (env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (explicit) {
    return explicit;
  }

  const branch = (env.CF_PAGES_BRANCH ?? '').trim();
  const cfPagesUrl = (env.CF_PAGES_URL ?? '').trim().replace(/\/+$/, '');

  if (cfPagesUrl && branch && !PRODUCTION_BRANCHES.has(branch)) {
    return cfPagesUrl;
  }

  const prodFallback = (
    env.PRODUCTION_SITE_URL ?? DEFAULT_PRODUCTION_SITE_URL
  )
    .trim()
    .replace(/\/+$/, '');

  if (!branch || PRODUCTION_BRANCHES.has(branch)) {
    return prodFallback;
  }

  return '';
}
