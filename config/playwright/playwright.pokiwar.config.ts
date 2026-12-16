import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';
import { browserReportDirectory } from '../../scripts/browser-report-directory.mjs';

export const repositoryRoot = resolve(__dirname, '../..');
const reportDirectory = browserReportDirectory(process.env.PLAYWRIGHT_HTML_OUTPUT_DIR ?? 'playwright-report/pokiwar');

export default defineConfig({
  testDir: resolve(repositoryRoot, 'tests/e2e'),
  testMatch: 'pokiwar-*.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: resolve(repositoryRoot, reportDirectory) }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' },
    },
  ],
});
