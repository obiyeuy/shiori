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
