import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPrivateOrigin, isTrustedOrigin, parseRuntimeConfig } from '../../src/lib/server/config.js';
import { handle } from '../../src/hooks.server.js';
const PUBLIC = 'https://site.example:80';
const PRIVATE = 'http://100.64.0.10:5180';
const base = { SESSION_SECRET: 'private-origin-test-secret-at-least-32', PUBLIC_SITE_URL: PUBLIC };
afterEach(() => vi.unstubAllEnvs());
describe('private origin configuration', () => {
  it('separates private entrances from canonical and additional public origins', () => {
    const config = parseRuntimeConfig({
      ...base,
      NODE_ENV: 'production',
      PRIVATE_SITE_ORIGINS: ` ${PRIVATE},${PRIVATE} `,
      EXTRA_SITE_ORIGINS: 'https://extra.example',
      TAILSCALE_HTTP: 'true'
    });
    expect(config.publicSiteUrl).toBe(PUBLIC);
    expect(config.privateSiteOrigins).toEqual([PRIVATE]);
    expect(isTrustedOrigin(config, PRIVATE)).toBe(true);
    expect(isPrivateOrigin(config, PUBLIC)).toBe(false);
    expect(isPrivateOrigin(config, 'https://extra.example')).toBe(false);
  });
  it('falls back only in development and hides private routes in production and tests', () => {
    expect(parseRuntimeConfig({ ...base, NODE_ENV: 'development' }).privateSiteOrigins).toEqual([PUBLIC]);
    for (const NODE_ENV of ['production', 'test'])
      expect(parseRuntimeConfig({ ...base, NODE_ENV }).privateSiteOrigins).toEqual([]);
  });
  it.each([
    'https://user:pass@private.example',
    'https://private.example/path',
    'https://private.example/?x=1',
    'http://203.0.113.5:5180',
    'javascript:alert(1)'
  ])('rejects invalid private origin %s', (origin) => {
    expect(() =>
      parseRuntimeConfig({ ...base, NODE_ENV: 'production', PRIVATE_SITE_ORIGINS: origin, TAILSCALE_HTTP: 'true' })
    ).toThrow();
  });
});
async function request(
  origin: string,
  path: string,
  method = 'GET',
  headers: Record<string, string> = {},
  configured = true
) {
  for (const [key, value] of Object.entries({
    ...base,
    NODE_ENV: 'production',
    PRIVATE_SITE_ORIGINS: configured ? PRIVATE : '',
    TAILSCALE_HTTP: 'true'
  }))
    vi.stubEnv(key, value);
  const url = new URL(path, origin);
  const resolve = vi.fn(async () => new Response('resolved'));
  const event = {
    request: new Request(url, { method, headers }),
    url,
    route: { id: url.pathname },
    cookies: { get: vi.fn() },
    locals: { owner: null }
  } as unknown as Parameters<typeof handle>[0]['event'];
  return { response: await handle({ event, resolve }), resolve, event };
}
describe('private route hiding', () => {
  it.each([
    '/workspace',
    '/workspace/__data.json',
    '/clippings',
    '/%63lippings/item',
    '/clippings-assets/item/a.png',
    '/login',
    '/logout',
    '/auth/github',
    '/auth/github/callback',
    '/auth/reauthenticate'
  ])('returns a plain 404 before auth or CSRF on public %s', async (path) => {
    for (const method of ['GET', 'POST', 'HEAD']) {
      const { response, resolve, event } = await request(PUBLIC, path, method);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('Not Found');
      expect(response.headers.has('location')).toBe(false);
      expect(resolve).not.toHaveBeenCalled();
      expect(event.cookies.get).not.toHaveBeenCalled();
    }
  });
  it('serves private login, redirects protected pages and enforces same-entrance CSRF', async () => {
    expect((await request(PRIVATE, '/login')).response.status).toBe(200);
    expect((await request(PRIVATE, '/workspace')).response.status).toBe(303);
    expect((await request(PRIVATE, '/clippings')).response.status).toBe(303);
    expect((await request(PRIVATE, '/clippings-assets/item/a.png')).response.status).toBe(401);
    expect((await request(PRIVATE, '/login', 'POST', { origin: PRIVATE })).response.status).toBe(200);
    expect((await request(PRIVATE, '/login', 'POST', { origin: PUBLIC })).response.status).toBe(403);
  });
  it('hides unconfigured private entrances and keeps public content accessible', async () => {
    expect((await request(PRIVATE, '/login', 'GET', {}, false)).response.status).toBe(404);
    expect((await request('https://other.example', '/workspace')).response.status).toBe(404);
    expect((await request(PUBLIC, '/articles')).response.status).toBe(200);
  });
});

it.each<Record<string, string>>([
  { host: 'site.example:80', 'x-forwarded-host': '100.64.0.10:5180' },
  { host: '100.64.0.10:5180', 'x-forwarded-host': 'site.example:80' },
  { 'x-forwarded-host': '100.64.0.10:5180, evil.test' },
  { host: '100.64.0.10:5180@evil.test' }
])('rejects conflicting authorities before reading session cookies', async (headers) => {
  const { response, event, resolve } = await request(PRIVATE, '/workspace/operations', 'GET', headers);
  expect(response.status).toBe(404);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(event.cookies.get).not.toHaveBeenCalled();
  expect(resolve).not.toHaveBeenCalled();
});
it('does not trust forged private forwarding headers on the public entrance', async () => {
  const { response, event } = await request(PUBLIC, '/workspace/operations/__data.json', 'GET', {
    'x-forwarded-host': '100.64.0.10:5180',
    host: 'site.example:80'
  });
  expect(response.status).toBe(404);
  expect(event.cookies.get).not.toHaveBeenCalled();
});
