import { afterEach, it, expect, vi } from 'vitest';
import { handle } from '../../src/hooks.server.js';

afterEach(() => vi.unstubAllEnvs());
function event(
  host: string,
  method = 'GET',
  path = '/login?next=%2Fworkspace%2Fcontent',
  canonical = 'http://localhost:5181'
) {
  vi.stubEnv('DATABASE_URL', 'postgres://test');
  vi.stubEnv('SESSION_SECRET', 'login-origin-unit-test-secret-at-least-32');
  vi.stubEnv('PUBLIC_SITE_URL', canonical);
  const url = new URL(path, canonical);
  return {
    request: new Request(url, { method, headers: { host } }),
    url,
    route: { id: path.split('?')[0] },
    cookies: { get: () => undefined },
    locals: { owner: null }
  } as unknown as Parameters<typeof handle>[0]['event'];
}
async function response(host: string, method = 'GET', path?: string, canonical?: string) {
  return handle({ event: event(host, method, path, canonical), resolve: async () => new Response('resolved') });
}
it.each(['127.0.0.1:5181', '[::1]:5181'])('redirects local alias %s before rendering the login form', async (host) => {
  const r = await response(host);
  expect(r.status).toBe(303);
  expect(r.headers.get('location')).toBe('http://localhost:5181/login?next=%2Fworkspace%2Fcontent');
  expect(r.headers.get('cache-control')).toContain('no-store');
  expect(r.headers.get('referrer-policy')).toBe('same-origin');
  expect(r.headers.get('x-content-type-options')).toBe('nosniff');
});
it('uses the raw Host even when adapter ORIGIN already normalized the request URL', async () => {
  const e = event('127.0.0.1:5181');
  expect(e.url.origin).toBe('http://localhost:5181');
  const r = await handle({ event: e, resolve: async () => new Response('must redirect') });
  expect(r.status).toBe(303);
});
it('redirects HEAD and private navigation, and supports a canonical IPv4 address', async () => {
  expect((await response('127.0.0.1:5181', 'HEAD')).status).toBe(303);
  const r = await response('localhost:5181', 'GET', '/workspace/content?type=note', 'http://127.0.0.1:5181');
  expect(r.headers.get('location')).toBe('http://127.0.0.1:5181/workspace/content?type=note');
});
it.each([
  'localhost:5181',
  'localhost:5182',
  'evil.test:5181',
  'localhost.evil.test:5181',
  '127.0.0.2:5181',
  'localhost:5181@evil.test',
  'localhost:5181/path',
  '127.0.0.1:5182',
  '127.0.0.1:5181/path',
  'user@127.0.0.1:5181'
])('does not redirect a canonical, unrelated or malformed Host %s', async (host) => {
  const r = await response(host);
  expect(r.status).toBe(200);
  expect(r.headers.get('location')).toBeNull();
});
it('never redirects public pages, production domains, or mutation requests', async () => {
  expect((await response('127.0.0.1:5181', 'GET', '/articles')).status).toBe(200);
  expect((await response('127.0.0.1:5181', 'GET', '/login', 'https://site.example')).status).toBe(200);
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const r = await response('127.0.0.1:5181', method);
    expect(r.status).toBe(403);
    expect(r.headers.get('location')).toBeNull();
  }
});
it('adds baseline safety headers to public responses without replacing route headers', async () => {
  const e = event('localhost:5181', 'GET', '/articles');
  const r = await handle({
    event: e,
    resolve: async () => new Response('public', { headers: { 'cache-control': 'public, max-age=300' } })
  });
  expect(r.headers.get('referrer-policy')).toBe('same-origin');
  expect(r.headers.get('x-content-type-options')).toBe('nosniff');
  expect(r.headers.get('cache-control')).toBe('public, max-age=300');
});
