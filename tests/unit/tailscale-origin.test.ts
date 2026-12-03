import { describe, expect, it } from 'vitest';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
import { verifyCsrf } from '../../src/lib/server/auth/session.js';

const environment = {
  DATABASE_URL: 'postgres://db/site',
  SESSION_SECRET: 'tailscale-private-origin-test-secret',
  NODE_ENV: 'production'
};

describe('production Tailscale HTTP origin', () => {
  it.each(['http://100.64.0.0:5180', 'http://100.127.175.51:5180', 'http://100.127.255.255:5180'])(
    'accepts an explicitly enabled tailnet IP: %s',
    (origin) => {
      const config = parseRuntimeConfig({
        ...environment,
        PUBLIC_SITE_URL: origin,
        TAILSCALE_HTTP: 'true'
      });
      expect(config.publicSiteUrl).toBe(origin);
      expect(config.nodeEnv).toBe('production');
    }
  );

  it.each([undefined, 'false'])('rejects HTTP tailnet access without opt-in: %s', (enabled) => {
    expect(() =>
      parseRuntimeConfig({
        ...environment,
        PUBLIC_SITE_URL: 'http://100.127.175.51:5180',
        TAILSCALE_HTTP: enabled
      })
    ).toThrow();
  });

  it.each([
    'http://100.63.255.255:5180',
    'http://100.128.0.0:5180',
    'http://8.8.8.8:5180',
    'http://10.0.0.1:5180',
    'http://192.168.1.1:5180',
    'http://tx-vm.tailbf19f7.ts.net:5180',
    'http://site.example:5180'
  ])('does not allow other HTTP destinations even with opt-in: %s', (origin) => {
    expect(() => parseRuntimeConfig({ ...environment, PUBLIC_SITE_URL: origin, TAILSCALE_HTTP: 'true' })).toThrow();
  });

  it.each([
    'http://owner@100.127.175.51:5180',
    'http://100.127.175.51:5180/workspace',
    'http://100.127.175.51:5180/?mode=private',
    'http://100.127.175.51:5180/#private'
  ])('continues to require a credential-free origin: %s', (origin) => {
    expect(() => parseRuntimeConfig({ ...environment, PUBLIC_SITE_URL: origin, TAILSCALE_HTTP: 'true' })).toThrow();
  });

  it('keeps HTTPS production origins valid by default', () => {
    expect(parseRuntimeConfig({ ...environment, PUBLIC_SITE_URL: 'https://site.example' }).publicSiteUrl).toBe(
      'https://site.example'
    );
  });

  it('does not loosen same-origin request protection for private HTTP', () => {
    const config = parseRuntimeConfig({
      ...environment,
      PUBLIC_SITE_URL: 'http://100.127.175.51:5180',
      TAILSCALE_HTTP: 'true'
    });
    expect(verifyCsrf('http://100.127.175.51:5180', config.publicSiteUrl)).toBe(true);
    expect(verifyCsrf('http://100.127.175.51:8080', config.publicSiteUrl)).toBe(false);
    expect(verifyCsrf('https://evil.example', config.publicSiteUrl)).toBe(false);
    expect(verifyCsrf(null, config.publicSiteUrl)).toBe(false);
  });
});
