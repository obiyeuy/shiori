import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
import { handle } from '../../src/hooks.server.js';

// One web process serves two entrances: the public HTTPS origin (canonical links, RSS) and a
// Tailscale-only admin origin. Owner pages must never be reachable from the public entrance.
const PUBLIC = 'https://site.example:15180';
const ADMIN = 'http://100.127.175.51:5180';
const base = { DATABASE_URL: 'postgres://db/site', SESSION_SECRET: 'admin-origin-unit-test-secret-at-least-32' };

afterEach(() => vi.unstubAllEnvs());

describe('split public and admin origins', () => {
  it('keeps the public origin canonical and the Tailscale origin for owner pages', () => {
    const config = parseRuntimeConfig({
      ...base,
      NODE_ENV: 'production',
      PUBLIC_SITE_URL: PUBLIC,
      ADMIN_SITE_URL: ADMIN,
      TAILSCALE_HTTP: 'true'
    });
    expect(config.publicSiteUrl).toBe(PUBLIC);
    expect(config.adminSiteUrl).toBe(ADMIN);
  });

  it('defaults the admin origin to the public origin', () => {
    const config = parseRuntimeConfig({ ...base, PUBLIC_SITE_URL: PUBLIC });
    expect(config.adminSiteUrl).toBe(PUBLIC);
  });

  it('rejects a plain-HTTP admin origin outside the tailnet in production', () => {
    expect(() =>
      parseRuntimeConfig({
        ...base,
        NODE_ENV: 'production',
        PUBLIC_SITE_URL: PUBLIC,
        ADMIN_SITE_URL: 'http://203.0.113.5:5180',
        TAILSCALE_HTTP: 'true'
      })
    ).toThrow(/HTTPS/);
  });
});

function request(origin: string, path: string, method = 'GET', headers: Record<string, string> = {}) {
  vi.stubEnv('DATABASE_URL', base.DATABASE_URL);
  vi.stubEnv('SESSION_SECRET', base.SESSION_SECRET);
  vi.stubEnv('PUBLIC_SITE_URL', PUBLIC);
  vi.stubEnv('ADMIN_SITE_URL', ADMIN);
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
  it.each(['/login', '/workspace', '/clippings', '/auth/github', '/media/private/abc'])(
    'are hidden from the public entrance: %s',
    async (path) => {
      expect((await request(PUBLIC, path)).status).toBe(404);
    }
  );

  it('still serves public pages on the public entrance', async () => {
    expect((await request(PUBLIC, '/articles')).status).toBe(200);
  });

  it('serves the login page and accepts same-origin posts on the admin entrance', async () => {
    expect((await request(ADMIN, '/login')).status).toBe(200);
    const post = await request(ADMIN, '/login', 'POST', { origin: ADMIN });
    expect(post.status).toBe(200);
  });

  it('rejects admin posts whose Origin is the public entrance', async () => {
    expect((await request(ADMIN, '/login', 'POST', { origin: PUBLIC })).status).toBe(403);
  });
});
