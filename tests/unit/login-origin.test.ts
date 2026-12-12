import { afterEach, expect, it, vi } from 'vitest';
import { handle } from '../../src/hooks.server.js';
afterEach(() => vi.unstubAllEnvs());
it('uses the exact configured private origin and preserves public response headers', async () => {
  vi.stubEnv('SESSION_SECRET', 'private-origin-unit-test-secret-at-least-32');
  vi.stubEnv('PUBLIC_SITE_URL', 'http://localhost:5181');
  vi.stubEnv('PRIVATE_SITE_ORIGINS', 'http://localhost:5181');
  const response = async (origin: string, path: string) => {
    const url = new URL(path, origin);
    const event = {
      request: new Request(url),
      url,
      route: { id: path },
      cookies: { get: () => undefined },
      locals: { owner: null }
    } as unknown as Parameters<typeof handle>[0]['event'];
    return handle({
      event,
      resolve: async () => new Response('ok', { headers: { 'cache-control': 'public, max-age=300' } })
    });
  };
  expect((await response('http://127.0.0.1:5181', '/login')).status).toBe(404);
  expect((await response('http://localhost:5181', '/login')).status).toBe(200);
  const result = await response('http://127.0.0.1:5181', '/articles');
  expect(result.headers.get('cache-control')).toBe('public, max-age=300');
  expect(result.headers.get('x-content-type-options')).toBe('nosniff');
});
