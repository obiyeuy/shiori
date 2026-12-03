import { describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
const state = vi.hoisted(() => ({ missing: false }));
vi.mock('../../src/lib/server/db/client.js', () => ({ getDb: () => ({}) }));
vi.mock('../../src/lib/server/media/service.js', () => ({
  MediaService: class {
    async authorizeMedia() {
      if (state.missing) throw Error('missing');
      return { url: 'https://images.test/i/a.png' };
    }
  }
}));
const { serveMedia } = await import('../../src/lib/server/media/http.js');
function event(method = 'GET', owner = false) {
  const url = new URL('http://localhost/media/public/demo');
  return {
    request: new Request(url, { method }),
    params: { key: 'demo' },
    url,
    locals: { owner: owner ? {} : null }
  } as unknown as RequestEvent;
}
describe('remote image responses', () => {
  it('redirects GET and HEAD to the image host without serving local bytes', async () => {
    state.missing = false;
    for (const method of ['GET', 'HEAD']) {
      const response = await serveMedia(event(method), false);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('https://images.test/i/a.png');
      expect(await response.text()).toBe('');
    }
  });
  it('requires authentication on the workspace image alias', async () => {
    expect((await serveMedia(event(), true)).status).toBe(401);
    expect((await serveMedia(event('GET', true), true)).headers.get('cache-control')).toBe('private, no-store');
  });
  it('fails closed for unmigrated or invalid remote records', async () => {
    state.missing = true;
    const response = await serveMedia(event(), false);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    state.missing = false;
  });
});
