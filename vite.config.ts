import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  DEFAULT_PRODUCTION_SITE_URL,
  isPreviewDeploymentBranch,
  resolveCanonicalSiteUrl,
} from './src/utils/canonicalUrl';

export default defineConfig(() => {
  const canonicalBase = resolveCanonicalSiteUrl({
    VITE_SITE_URL: process.env.VITE_SITE_URL,
    CF_PAGES_URL: process.env.CF_PAGES_URL,
    CF_PAGES_BRANCH: process.env.CF_PAGES_BRANCH,
    PRODUCTION_SITE_URL: DEFAULT_PRODUCTION_SITE_URL,
  });

  const isPreview = isPreviewDeploymentBranch(process.env.CF_PAGES_BRANCH);
  const gscVerificationToken = (process.env.VITE_GSC_VERIFICATION_TOKEN ?? '').trim();
  const canonicalHref = canonicalBase ? `${canonicalBase}/` : `${DEFAULT_PRODUCTION_SITE_URL}/`;

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-seo-and-canonical-meta',
        transformIndexHtml(html) {
          const robotsContent = isPreview ? 'noindex, nofollow' : 'index, follow';
          const gscMeta = gscVerificationToken
            ? `\n    <meta name="google-site-verification" content="${gscVerificationToken}" />`
            : '';

          return html
            .replace(/__CANONICAL_URL__/g, canonicalHref)
            .replace(/__ROBOTS_DIRECTIVE__/g, robotsContent)
            .replace('<!-- __GSC_VERIFICATION__ -->', gscMeta);
        },
      },
    ],
    define: {
      __APP_CANONICAL_URL__: JSON.stringify(canonicalHref),
    },
    worker: {
      format: 'es',
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
