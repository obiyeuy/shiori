import { defineConfig } from 'vitest/config';
import base from './vitest.config';

// Integration tests run as one node project; the unit/browser project split does not apply here.
const { projects: _projects, ...shared } = base.test ?? {};

export default defineConfig({
  ...base,
  test: {
    ...shared,
    include: ['tests/integration/**/*.test.ts'],
    setupFiles: ['tests/helpers/integration-guard.ts']
  }
});
