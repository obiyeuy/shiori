import { afterEach, describe, expect, it, vi } from 'vitest';
import { isTrustedOrigin, parseRuntimeConfig } from '../../src/lib/server/config.js';
import { handle } from '../../src/hooks.server.js';

// One web process serves two entrances: the public HTTPS origin (canonical links, RSS) and a
// Tailscale HTTP origin. Both may use owner pages; any other Host is rejected for them.
const PUBLIC = 'https://site.example:80';
const TAILNET = 'http://100.127.175.51:5180';
const base = { DATABASE_URL: 'postgres://db/site', SESSION_SECRET: 'site-origins-unit-test-secret-at-least-32' };

afterEach(() => vi.unstubAllEnvs());

describe('trusted site origins', () => {
  it('keeps the public origin canonical and trusts the extra Tailscale origin', () => {
    const config = parseRuntimeConfig({
      ...base,
      NODE_ENV: 'production',
      PUBLIC_SITE_URL: PUBLIC,
      EXTRA_SITE_ORIGINS: TAILNET,
      TAILSCALE_HTTP: 'true'
    });
    expect(config.publicSiteUrl).toBe(PUBLIC);
    expect(config.trustedOrigins).toEqual([PUBLIC, TAILNET]);
    expect(isTrustedOrigin(config, TAILNET)).toBe(true);
    expect(isTrustedOrigin(config, 'http://evil.example')).toBe(false);
  });

  it('trusts only the public origin by default', () => {
    expect(parseRuntimeConfig({ ...base, PUBLIC_SITE_URL: PUBLIC }).trustedOrigins).toEqual([PUBLIC]);
  });

  it('rejects a plain-HTTP extra origin outside the tailnet in production', () => {
    expect(() =>
      parseRuntimeConfig({
        ...base,
        NODE_ENV: 'production',
        PUBLIC_SITE_URL: PUBLIC,
        EXTRA_SITE_ORIGINS: 'http://203.0.113.5:5180',
        TAILSCALE_HTTP: 'true'
      })
    ).toThrow(/HTTPS/);
  });
});

function request(origin: string, path: string, method = 'GET', headers: Record<string, string> = {}) {
  vi.stubEnv('DATABASE_URL', base.DATABASE_URL);
  vi.stubEnv('SESSION_SECRET', base.SESSION_SECRET);
  vi.stubEnv('PUBLIC_SITE_URL', PUBLIC);
  vi.stubEnv('EXTRA_SITE_ORIGINS', TAILNET);
  vi.stubEnv('TAILSCALE_HTTP', 'true');
  const url = new URL(path, origin);
  const event = {
    request: new Request(url, { method, headers: { host: url.host, ...headers } }),
    url,
    route: { id: url.pathname },
    cookies: { get: () => undefined },
    locals: { owner: null }
  } as unknown as Parameters<typeof handle>[0]['event'];
  return handle({ event, resolve: async () => new Response('resolved') });
}

describe('owner pages on a shared process', () => {
  it.each([PUBLIC, TAILNET])('serves login and same-origin posts on %s', async (origin) => {
    expect((await request(origin, '/login')).status).toBe(200);
    expect((await request(origin, '/login', 'POST', { origin })).status).toBe(200);
  });

  it('rejects a post whose Origin is the other entrance', async () => {
    expect((await request(TAILNET, '/login', 'POST', { origin: PUBLIC })).status).toBe(403);
  });

  it.each(['/login', '/workspace'])('hides owner pages from an untrusted Host: %s', async (path) => {
    expect((await request('https://evil.example', path)).status).toBe(404);
  });

  it('still serves public pages on any Host', async () => {
    expect((await request('https://evil.example', '/articles')).status).toBe(200);
  });
});
