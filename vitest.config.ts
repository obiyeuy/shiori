import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

// Node tests cover pure logic, server modules and loaders.
const unit = {
  environment: 'node' as const,
  include: ['tests/**/*.test.ts'],
  exclude: ['tests/**/*.browser.test.ts'],
  testTimeout: 20000,
  hookTimeout: 30000
};

// Browser tests mount real components in Chrome and check what renders, how it looks and how it reacts.
const chrome = process.env.CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export default defineConfig({
  test: {
    ...unit,
    projects: [
      { test: { name: 'unit', ...unit } },
      {
        extends: './vite.config.ts',
        test: {
          name: 'browser',
          include: ['tests/**/*.browser.test.ts'],
          setupFiles: ['tests/helpers/browser-setup.ts'],
          testTimeout: 20000,
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            viewport: { width: 1440, height: 900 },
            provider: playwright({ launchOptions: { executablePath: chrome } }),
            instances: [{ browser: 'chromium' }]
          }
        }
      }
    ]
  }
});
