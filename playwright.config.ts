import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end check of the demo flow. Runs against a local production build by default;
 * set BASE_URL to test a deployed site (e.g. BASE_URL=https://vanpack-3d.onrender.com).
 */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';
const SWIFTSHADER = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: BASE_URL, trace: 'retain-on-failure', launchOptions: { args: SWIFTSHADER } },
  projects: [
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'iphone-13', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run build && PORT=4173 npm start', url: `${BASE_URL}/health`, reuseExistingServer: !process.env.CI, timeout: 180_000 },
});
