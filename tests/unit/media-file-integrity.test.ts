import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestEvent } from '@sveltejs/kit';
const state = vi.hoisted(() => ({ row: null as null | Record<string, unknown> }));
vi.mock('../../src/lib/server/db/client.js', () => ({
  getDb: () => ({ query: async () => ({ rows: state.row ? [state.row] : [] }) })
}));
import { serveMedia } from '../../src/lib/server/media/http';
const key = '38631485-3946-4c6e-941d-e64047e70a6e';
function event(owner = false): RequestEvent {
  const url = new URL(`http://localhost/media/${owner ? 'private' : 'public'}/${key}`);
  return {
    request: new Request(url),
    params: { key },
    url,
    locals: { owner: owner ? {} : null }
  } as unknown as RequestEvent;
}
beforeEach(() => {
  state.row = {
    provider: 'lsky',
    remote_url: 'https://images.test/i/a.png',
    mime: 'image/png',
    bytes: '10',
    public_at: new Date(),
    name: 'a.png'
  };
});
describe('remote media registration integrity', () => {
  it.each([
    'http://images.test/i/a.png',
    'javascript:alert(1)',
    'https://name:{{PASSWORD_ajj6y7jk}}@images.test/i/a.png',
    'not-a-url'
  ])('rejects unsafe destination %s', async (url) => {
    state.row!.remote_url = url;
    expect((await serveMedia(event(), false)).status).toBe(404);
  });
  it.each([-1, 0, 'invalid', 9007199254740992])('rejects invalid image byte metadata %s', async (bytes) => {
    state.row!.bytes = bytes;
    expect((await serveMedia(event(), false)).status).toBe(404);
  });
  it('does not turn unmigrated local metadata into a filesystem response', async () => {
    state.row!.provider = 'local';
    state.row!.remote_url = null;
    expect((await serveMedia(event(), false)).status).toBe(404);
  });
  it('redirects a valid public image without reading local files', async () => {
    const r = await serveMedia(event(), false);
    expect(r.status).toBe(307);
    expect(r.headers.get('location')).toBe('https://images.test/i/a.png');
    expect(await r.text()).toBe('');
  });
  it('retains authentication on the workspace alias while the image host URL itself is public', async () => {
    state.row!.public_at = null;
    expect((await serveMedia(event(), false)).status).toBe(404);
    const r = await serveMedia(event(true), true);
    expect(r.status).toBe(307);
    expect(r.headers.get('cache-control')).toBe('private, no-store');
  });
});
