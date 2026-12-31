import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'content-health.spec.ts',
  fullyParallel: false,
  workers: 1,
  outputDir: resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification/site-health-browser', 'playwright'),
  reporter: 'list',
  timeout: 30000,
  use: {
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    extraHTTPHeaders: { 'x-forwarded-proto': 'http' }
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }
  ]
});
