import { afterEach, expect, it, vi } from 'vitest';
import type { Handle } from '@sveltejs/kit';
const state = vi.hoisted(() => ({ pool: { end: vi.fn(async () => undefined) }, session: vi.fn() }));
vi.mock('../../src/lib/server/db/client.js', () => ({ getDb: () => state.pool }));
vi.mock('../../src/lib/server/auth/service.js', () => ({ resolveSession: state.session }));
import { handle, init } from '../../src/hooks.server.js';
const config = () => {
  vi.stubEnv('DATABASE_URL', 'postgres://localhost/site');
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(32));
  vi.stubEnv('PUBLIC_SITE_URL', 'https://site.test');
  vi.stubEnv('NODE_ENV', 'test');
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
    cookies: { get: () => token }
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
  expect(state.session).not.toHaveBeenCalled();
});
it('passes authenticated private assets through with no-store headers', async () => {
  config();
  state.session.mockResolvedValue({ userId: 'owner' });
  const resolve = vi.fn(async () => new Response('ok'));
  const response = await handle({
    event: request('/clippings-assets/saved/a.png', 'token'),
    resolve
  } as unknown as Parameters<Handle>[0]);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(resolve).toHaveBeenCalledOnce();
});
it('closes the connection pool on shutdown without starting a scheduler', async () => {
  const before = new Set(process.listeners('sveltekit:shutdown'));
  await init();
  const added = process.listeners('sveltekit:shutdown').filter((listener) => !before.has(listener));
  expect(added).toHaveLength(1);
  for (const listener of added) {
    process.removeListener('sveltekit:shutdown', listener);
    await Reflect.apply(listener, process, []);
  }
  expect(state.pool.end).toHaveBeenCalledOnce();
});
