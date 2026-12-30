import { defineConfig } from '@playwright/test';
import health from './playwright.health.config';
import { resolve } from 'node:path';

export default defineConfig({
  ...health,
  testMatch: '*.spec.ts',
  outputDir: resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification/site-regression', 'playwright'),
  forbidOnly: true,
  retries: 0,
  reporter: [
    ['list'],
    [
      'json',
      { outputFile: resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification/site-regression', 'results.json') }
    ]
  ]
});
