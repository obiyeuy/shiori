import { describe, expect, it } from 'vitest';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';

describe('runtime configuration', () => {
  it('rejects a short session secret and accepts a complete local configuration', () => {
    expect(() => parseRuntimeConfig({ SESSION_SECRET: 'short' })).toThrow();
    const config = parseRuntimeConfig({
      SESSION_SECRET: '12345678901234567890123456789012'
    });
    expect(config.privateSiteOrigins).toEqual([config.publicSiteUrl]);
    expect(config.sessionCookieName).toBe('personal_site_session');
  });
});
