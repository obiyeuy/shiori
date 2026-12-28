import { afterEach, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({
  env: { NAVIDROME_URL: 'https://music.invalid', NAVIDROME_USER: 'test', NAVIDROME_PASSWORD: 'test-only' }
}));
vi.mock('$lib/server/music/catalog-cache', async (importOriginal) => {
  const { createMusicCatalog } = await importOriginal<typeof import('../../src/lib/server/music/catalog-cache')>();
  const { listPublicPlaylists, playlistSongs } = await import('../../src/lib/server/music/navidrome');
  return { musicCatalog: createMusicCatalog(listPublicPlaylists, playlistSongs, undefined, 0) };
});
import { GET as playlists } from '../../src/routes/api/music/playlists/+server';
import { GET as playlist } from '../../src/routes/api/music/playlist/+server';
afterEach(() => vi.unstubAllGlobals());

it('provides safe public playlist summaries and forwards only an allowed playlist ID upstream', async () => {
  const calls: URL[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = new URL(input);
    calls.push(url);
    const payload = url.pathname.endsWith('/getPlaylists')
      ? {
          playlists: {
            playlist: [
              {
                id: 'smart',
                name: '智能歌单',
                public: true,
                songCount: 1,
                owner: 'private-owner',
                comment: 'private-url'
              },
              { id: 'private', name: '私密歌单', public: false }
            ]
          }
        }
      : {
          playlist: {
            id: 'smart',
            public: true,
            entry: [
              { id: 'a', title: '曲目', artist: '测试', path: '/private/music', streamUrl: 'https://internal.invalid' }
            ]
          }
        };
    return Response.json({ 'subsonic-response': { status: 'ok', ...payload } });
  });
  const response = await playlists();
  expect(await response.json()).toEqual({
    playlists: [
      { id: 'random', name: '随心听' },
      { id: 'smart', name: '智能歌单', songCount: 1 }
    ]
  });
  const songs = await playlist({ url: new URL('http://localhost/api/music/playlist?id=smart') });
  expect(await songs.json()).toEqual({
    items: [{ id: 'a', title: '曲目', artist: '测试', streamUrl: '/api/music/stream/a' }]
  });
  expect(calls.at(-1)?.searchParams.get('id')).toBe('smart');
  const count = calls.filter((url) => url.pathname.endsWith('/getPlaylist')).length;
  expect((await playlist({ url: new URL('http://localhost/api/music/playlist?id=private') })).status).toBe(503);
  expect(calls.filter((url) => url.pathname.endsWith('/getPlaylist'))).toHaveLength(count);
  expect((await playlist({ url: new URL('http://localhost/api/music/playlist?id=..%2Fprivate') })).status).toBe(400);
});
it('sanitizes catalog errors and disables caching of failures', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new Error('https://internal.invalid?u=secret&t=token');
  });
  const response = await playlists();
  expect(response.status).toBe(503);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toEqual({ error: '音乐服务暂不可用' });
});
