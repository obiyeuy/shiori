import { afterEach, expect, it, vi } from 'vitest';
import type { Handle } from '@sveltejs/kit';
import { newSession, readSession } from '../../src/lib/server/auth/session.js';
import { handle } from '../../src/hooks.server.js';
const config = () => {
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(32));
  vi.stubEnv('PUBLIC_SITE_URL', 'https://site.test');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('PRIVATE_SITE_ORIGINS', 'https://site.test');
  vi.stubEnv('OWNER_PASSWORD_DIGEST', '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA');
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
function request(path: string, token?: string) {
  const url = new URL(path, 'https://site.test');
  return {
    url,
    route: { id: path },
    request: new Request(url),
    locals: { owner: null },
    cookies: { get: () => token, set: vi.fn(), delete: vi.fn() }
  } as unknown as Parameters<Handle>[0]['event'];
}
it('blocks private image requests without redirecting and keeps public assets independent of owner auth', async () => {
  config();
  const resolve = vi.fn(async () => new Response('ok'));
  const denied = await handle({
    event: request('/clippings-assets/saved/assets/a.png'),
    resolve
  } as unknown as Parameters<Handle>[0]);
  expect(denied.status).toBe(401);
  expect(denied.headers.has('location')).toBe(false);
  expect(resolve).not.toHaveBeenCalled();
  expect(denied.headers.get('cache-control')).toBe('private, no-store');
  const publicResponse = await handle({
    event: request('/content-assets/articles/live/a.png'),
    resolve
  } as unknown as Parameters<Handle>[0]);
  expect(publicResponse.status).toBe(200);
});
it('passes authenticated private assets through with no-store headers', async () => {
  config();
  const token = newSession('x'.repeat(32)).token;
  const resolve = vi.fn(async () => new Response('ok'));
  const response = await handle({
    event: request('/clippings-assets/saved/a.png', token),
    resolve
  } as unknown as Parameters<Handle>[0]);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(resolve).toHaveBeenCalledOnce();
});
it('renews the session on private requests without exposing auth on the public entrance', async () => {
  config();
  const issued = newSession('x'.repeat(32), Date.now() - 3600000);
  const event = request('/articles', issued.token);
  await handle({ event, resolve: async () => new Response('ok') });
  const token = vi.mocked(event.cookies.set).mock.calls[0][1];
  expect(readSession(token, 'x'.repeat(32))?.lastSeen).toBeGreaterThan(issued.payload.lastSeen);
  vi.stubEnv('PRIVATE_SITE_ORIGINS', 'https://private.test');
  const publicEvent = request('/articles', issued.token);
  await handle({ event: publicEvent, resolve: async () => new Response('ok') });
  expect(publicEvent.locals.owner).toBeNull();
  expect(publicEvent.cookies.set).not.toHaveBeenCalled();
});

it('leaves image discovery ahead of hydration hints without weakening security response headers', async () => {
  config();
  const resolve = vi.fn(
    async () =>
      new Response('<html></html>', {
        headers: {
          'content-security-policy': "default-src 'self'; script-src 'self' 'nonce-test'; frame-ancestors 'none'"
        }
      })
  );
  const response = await handle({ event: request('/articles'), resolve } as unknown as Parameters<Handle>[0]);
  const options = (
    resolve.mock.calls[0] as unknown as [unknown, { preload: (input: { type: string; path: string }) => boolean }]
  )[1];
  for (const type of ['js', 'css', 'font'])
    expect(options.preload({ type, path: '/_app/immutable/chunk.js' })).toBe(false);
  expect(response.headers.get('content-security-policy')).toContain("'nonce-test'");
  expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  expect(response.headers.get('x-frame-options')).toBe('DENY');
  expect(response.headers.get('strict-transport-security')).toBe('max-age=31536000');
});

it('keeps owner responses unframeable, prevents Set-Cookie on public cache, ignores conflicting authority cookies and secures malformed path 400s', async () => {
  config();
  vi.stubEnv('FRAME_ANCESTORS', 'https://dashboard.test');
  const secret = 'x'.repeat(32);

  // Owner response on a non-private route on privateOrigin must remain unframeable.
  const freshToken = newSession(secret).token;
  const ownerHtml = await handle({
    event: request('/articles', freshToken),
    resolve: async () =>
      new Response('<html></html>', {
        headers: {
          'content-type': 'text/html',
          'content-security-policy': "default-src 'self'; frame-ancestors 'none'"
        }
      })
  } as unknown as Parameters<Handle>[0]);
  expect(ownerHtml.headers.get('x-frame-options')).toBe('DENY');
  expect(ownerHtml.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");

  // Session renewal on a public-cacheable route must force private, no-store so Set-Cookie is never publicly cached.
  const staleToken = newSession(secret, Date.now() - 3600_000).token;
  const renewedAsset = await handle({
    event: request('/content-assets/articles/live/a.png', staleToken),
    resolve: async () =>
      new Response('img', {
        headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' }
      })
  } as unknown as Parameters<Handle>[0]);
  expect(renewedAsset.headers.get('cache-control')).toBe('private, no-store');

  // Invalid cookie deletion on a public-cacheable route must also force private, no-store.
  const deletedAsset = await handle({
    event: request('/content-assets/articles/live/a.png', 'invalid.token'),
    resolve: async () =>
      new Response('img', {
        headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable' }
      })
  } as unknown as Parameters<Handle>[0]);
  expect(deletedAsset.headers.get('cache-control')).toBe('private, no-store');

  // Conflicting Host / X-Forwarded-Host on privateOrigin non-private path must not authenticate or renew cookies.
  const conflictingUrl = new URL('/articles', 'https://site.test');
  const conflictingEvent = {
    url: conflictingUrl,
    route: { id: '/articles' },
    request: new Request(conflictingUrl, { headers: { 'x-forwarded-host': 'evil.test' } }),
    locals: { owner: null },
    cookies: { get: vi.fn(() => staleToken), set: vi.fn(), delete: vi.fn() }
  } as unknown as Parameters<Handle>[0]['event'];
  await handle({
    event: conflictingEvent,
    resolve: async () => new Response('ok')
  } as unknown as Parameters<Handle>[0]);
  expect(conflictingEvent.locals.owner).toBeNull();
  expect(conflictingEvent.cookies.get).not.toHaveBeenCalled();
  expect(conflictingEvent.cookies.set).not.toHaveBeenCalled();

  // Malformed percent-encoding in pathname returns 400 with full security headers.
  const malformed = await handle({
    event: request('/%E0%A4%A'),
    resolve: vi.fn(async () => new Response('ok'))
  } as unknown as Parameters<Handle>[0]);
  expect(malformed.status).toBe(400);
  expect(malformed.headers.get('x-content-type-options')).toBe('nosniff');
  expect(malformed.headers.get('x-frame-options')).toBe('DENY');
  expect(malformed.headers.get('cache-control')).toBe('private, no-store');
  expect(malformed.headers.get('strict-transport-security')).toBe('max-age=31536000');
});
