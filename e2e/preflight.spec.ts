import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import Papa from 'papaparse';

const SCREENSHOT_DIR =
  'C:/Users/Lenovo/.gemini/antigravity/brain/c66954ec-3e95-4fc3-8a00-c1f2917f6354/scratch/qa-screenshots';

const VIEWPORTS = [
  { width: 1440, height: 900, label: 'desktop-1440' },
  { width: 1024, height: 800, label: 'laptop-1024' },
  { width: 768, height: 1024, label: 'tablet-768' },
  { width: 390, height: 844, label: 'mobile-390' },
  { width: 375, height: 812, label: 'mobile-375' },
] as const;

test.describe('Meta Event Preflight — Full E2E, Privacy, Worker & Responsive QA', () => {
  test('serves SEO/static assets with HTTP 200 and enforces production canonical URL without external font CDNs', async ({
    page,
    request,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:4173') && !url.startsWith('blob:') && !url.startsWith('data:')) {
        externalRequests.push(url);
      }
    });

    const faviconRes = await request.get('/favicon.svg');
    expect(faviconRes.status()).toBe(200);
    expect(await faviconRes.text()).toContain('<svg');

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain(
      'Sitemap: https://meta-event-preflight.pages.dev/sitemap.xml'
    );

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain(
      '<loc>https://meta-event-preflight.pages.dev/</loc>'
    );

    await page.goto('/');
    const canonicalHref = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonicalHref).toBe('https://meta-event-preflight.pages.dev/');

    expect(externalRequests).toEqual([]);
  });

  test('completes first-time sample workflow and resets table filter on direct sample-to-sample switch', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Try Diagnostic Sample/i }).click();
    await expect(
      page.getByRole('heading', { name: /Step 2: Configure Event Settings/i })
    ).toBeVisible();

    await page.getByRole('button', { name: /Validate 8 Rows/i }).click();
    await expect(
      page.getByRole('heading', { name: /Step 3: Validation Results/i })
    ).toBeVisible();

    // Select Blocking Errors tab and inspect Row #6 drawer
    const errorsTab = page.getByRole('tab', { name: /Blocking Errors/i });
    await errorsTab.click();
    await expect(errorsTab).toHaveAttribute('aria-selected', 'true');

    await page.getByRole('button', { name: 'Inspect' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/Recommended fix/i);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Direct sample-to-sample switch resets activeFilter back to All Rows
    await page.getByRole('button', { name: /Clean POS Sample \(4 rows\)/i }).click();
    const allRowsTab = page.getByRole('tab', { name: /All Rows/i });
    await expect(allRowsTab).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByText(/All 4 events passed preflight checks and are ready for export/i)
    ).toBeVisible();
  });

  test('uploads custom CRM CSV, fixes settings, verifies downloaded JSON/CSV exports, and passes 0-leak PII canary audit', async ({
    page,
  }) => {
    const CANARY_EMAIL_1 = 'ava.canary.9942@horizon-crm.example';
    const CANARY_EMAIL_2 = 'broken.canary.3311@horizon-crm.example';
    const CANARY_PHONE_RAW = '5550179942';
    const CANARY_EXT_ID = 'CRM-CANARY-778899';
    const CANARIES = [
      CANARY_EMAIL_1,
      'ava.canary.9942',
      CANARY_EMAIL_2,
      'broken.canary.3311',
      CANARY_PHONE_RAW,
      '555-017-9942',
      CANARY_EXT_ID,
      '778899',
    ];

    const consoleMessages: string[] = [];
    const networkPayloads: string[] = [];

    page.on('console', (msg) => {
      consoleMessages.push(msg.text());
    });
    page.on('pageerror', (err) => {
      consoleMessages.push(err.message);
    });
    page.on('request', (req) => {
      networkPayloads.push(`${req.method()} ${req.url()} ${req.postData() ?? ''}`);
    });

    await page.goto('/');

    const recentDate = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const staleDate = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
    const customCsv = [
      'event_id,event_name,action_source,event_time,email,phone,first_name,zip_code,country,external_id,lead_id,value,currency',
      `evt_c_1,Purchase,physical_store,${recentDate} 14:30:00,${CANARY_EMAIL_1},555-017-9942,Zoë,02138,US,${CANARY_EXT_ID},,199.95,USD`,
      `evt_c_2,Lead,phone_call,${recentDate} 15:00:00,lead.ok@horizon-crm.example,+1 555-018-2211,José,07030,US,CRM-OK-2,987654321012345,,`,
      `evt_c_1,Purchase,physical_store,${recentDate} 14:30:00,${CANARY_EMAIL_1},555-017-9942,Zoë,02138,US,${CANARY_EXT_ID},,199.95,USD`,
      `evt_c_4,Purchase,physical_store,,${CANARY_EMAIL_2},+1 555-012-0000,Liam,10001,US,CRM-BAD-4,,TBD,EURO`,
      `evt_c_5,Purchase,email,${staleDate} 12:00:00,stale.row@horizon-crm.example,+1 555-013-9090,Maya,94107,US,CRM-STALE-5,,75.00,USD`,
    ].join('\r\n');

    await page.locator('#crm-file-upload-input').setInputFiles({
      name: 'canary-crm-upload.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(customCsv, 'utf8'),
    });

    await expect(page.getByText('canary-crm-upload.csv')).toBeVisible();
    await page.getByRole('button', { name: /Continue to Field Mapping/i }).click();

    // Configure explicit timezone and fallback phone country code
    await page.locator('#timezone-select').selectOption('America/New_York');
    await page.locator('#phone-country-select').selectOption('1');

    await page.getByRole('button', { name: /Validate 5 Rows/i }).click();
    await expect(
      page.getByText(/2 of 5 events \(40%\) are valid for CAPI JSON export/i)
    ).toBeVisible();

    await page.getByRole('button', { name: /Preview & Export Results/i }).click();

    // Download Valid Events JSON and verify structure
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Valid Events JSON/i }).click(),
    ]);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const downloadedJsonText = await fs.readFile(jsonPath!, 'utf8');
    const parsedPayload = JSON.parse(downloadedJsonText);

    expect(Array.isArray(parsedPayload.data)).toBe(true);
    expect(parsedPayload.data).toHaveLength(2);
    expect(parsedPayload.data[0].event_name).toBe('Purchase');
    expect(parsedPayload.data[0].action_source).toBe('physical_store');
    expect(typeof parsedPayload.data[0].event_time).toBe('number');
    expect(parsedPayload.data[0].user_data.em[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(parsedPayload.data[0].user_data.ph[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(parsedPayload.data[0].user_data.external_id[0]).toMatch(/^[a-f0-9]{64}$/);
    expect(parsedPayload.data[0].custom_data).toEqual({
      value: 199.95,
      currency: 'USD',
    });
    // Non-hashable Meta lead_id must remain raw
    expect(parsedPayload.data[1].user_data.lead_id).toBe('987654321012345');

    // Download Excluded Rows CSV and verify structure & PII redaction
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Download Excluded Rows CSV/i }).click(),
    ]);
    const csvPath = await csvDownload.path();
    expect(csvPath).toBeTruthy();
    const downloadedExcludedCsv = await fs.readFile(csvPath!, 'utf8');
    expect(downloadedExcludedCsv).toContain('EVENT_TIME_OLDER_THAN_7_DAYS');
    expect(downloadedExcludedCsv).not.toContain('62-day');
    const parsedExcluded = Papa.parse<string[]>(downloadedExcludedCsv.trim(), { header: false });
    expect(parsedExcluded.data).toHaveLength(4); // 1 header + 3 excluded rows (duplicate + invalid purchase + >7d stale)

    // Check browser storage
    const storageDump = await page.evaluate(() => {
      return JSON.stringify({
        local: Object.entries(window.localStorage),
        session: Object.entries(window.sessionStorage),
      });
    });

    expect(storageDump).toBe('{"local":[],"session":[]}');

    // Verify ZERO PII canary leaks in console, network, storage, valid JSON, and masked excluded CSV
    const combinedAuditSurface = [
      ...consoleMessages,
      ...networkPayloads,
      storageDump,
      downloadedJsonText,
      downloadedExcludedCsv,
    ].join('\n');

    for (const canary of CANARIES) {
      expect(combinedAuditSurface).not.toContain(canary);
    }

    // Start a New Import clears state completely
    await page.getByRole('button', { name: /Start a New Import/i }).click();
    await expect(page.getByText('canary-crm-upload.csv')).toBeHidden();
  });

  test('executes Web Worker path cleanly for >= 500 rows in Chromium', async ({ page }) => {
    await page.goto('/');
    const recentTs = Math.floor(Date.now() / 1000) - 3600;
    const lines = ['event_id,event_name,action_source,event_time,email,value,currency'];
    for (let i = 1; i <= 525; i++) {
      lines.push(
        `evt_w_${i},Purchase,physical_store,${recentTs},worker${i}@batch.example,42.00,USD`
      );
    }

    await page.locator('#crm-file-upload-input').setInputFiles({
      name: 'worker-525.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(lines.join('\n'), 'utf8'),
    });

    await page.getByRole('button', { name: /Continue to Field Mapping/i }).click();
    await page.getByRole('button', { name: /Validate 525 Rows/i }).click();

    await expect(
      page.getByText(/All 525 events passed preflight checks and are ready for export/i)
    ).toBeVisible();
  });

  test('maintains zero horizontal overflow across 1440, 1024, 768, 390, and 375 px viewports and captures screenshots', async ({
    page,
  }) => {
    await fs.mkdir(SCREENSHOT_DIR, { recursive: true });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');

      // Check both document and main container overflow so overflow-x: clip on body cannot mask card overflow
      const checkNoOverflow = () =>
        page.evaluate(() => {
          const docOk = document.documentElement.scrollWidth <= window.innerWidth;
          const mainEl = document.querySelector('main');
          const mainOk = mainEl ? mainEl.scrollWidth <= window.innerWidth : true;
          return docOk && mainOk;
        });

      // Stage 1: Upload
      expect(await checkNoOverflow(), `Upload overflow at ${vp.width}px`).toBe(true);

      if (vp.width === 1440 || vp.width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `01-upload-${vp.label}.png`),
          fullPage: true,
        });
      }

      // Stage 2: Mapping (via Diagnostic Sample)
      await page.getByRole('button', { name: /Try Diagnostic Sample/i }).click();
      await expect(
        page.getByRole('heading', { name: /Step 2: Configure Event Settings/i })
      ).toBeVisible();

      expect(await checkNoOverflow(), `Mapping overflow at ${vp.width}px`).toBe(true);

      if (vp.width === 1440 || vp.width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `02-mapping-${vp.label}.png`),
          fullPage: false,
        });
      }

      // Stage 3: Validate + Row Drawer
      await page.getByRole('button', { name: /Validate 8 Rows/i }).click();
      await expect(
        page.getByRole('heading', { name: /Step 3: Validation Results/i })
      ).toBeVisible();

      expect(await checkNoOverflow(), `Validate overflow at ${vp.width}px`).toBe(true);

      if (vp.width === 1440 || vp.width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `03-validate-${vp.label}.png`),
          fullPage: false,
        });
      }

      // Open Drawer & check overflow
      await page.getByRole('button', { name: 'Inspect' }).nth(5).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      if (vp.width === 1440 || vp.width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `03b-drawer-${vp.label}.png`),
          fullPage: false,
        });
      }
      await page.keyboard.press('Escape');

      // Stage 4: Export
      await page.getByRole('button', { name: /Preview & Export Results/i }).click();
      await expect(
        page.getByRole('heading', { name: /Step 4: Preview & Export/i })
      ).toBeVisible();

      expect(await checkNoOverflow(), `Export overflow at ${vp.width}px`).toBe(true);

      if (vp.width === 1440 || vp.width === 375) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `04-export-${vp.label}.png`),
          fullPage: false,
        });
      }
    }
  });
});
