import { afterEach, expect, it, vi } from 'vitest';
import sharp from 'sharp';
vi.mock('$env/dynamic/private', () => ({
  env: { NAVIDROME_URL: 'https://music.invalid', NAVIDROME_USER: 'test-user', NAVIDROME_PASSWORD: 'test-password' }
}));
vi.mock('$lib/server/music/navidrome', () => import('../../src/lib/server/music/navidrome'));
// The playlist cache has its own tests; here every request should reach the (stubbed) upstream.
vi.mock('$lib/server/music/playlist-cache', async () => {
  const { listSongs } = await import('../../src/lib/server/music/navidrome');
  return { cachedSongs: () => listSongs() };
});
import { GET as playlist } from '../../src/routes/api/music/playlist/+server';
import { GET as stream } from '../../src/routes/api/music/stream/[id]/+server';
import { GET as cover } from '../../src/routes/api/music/cover/[id]/+server';
afterEach(() => vi.unstubAllGlobals());
it('serves normal and valid empty playlists with local encoded URLs', async () => {
  for (const songs of [[], [{ id: 'a/b', title: '晚风', artist: '歌手' }]]) {
    vi.stubGlobal('fetch', async () =>
      Response.json({ 'subsonic-response': { status: 'ok', randomSongs: { song: songs } } })
    );
    const response = await playlist();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: songs.length ? [{ id: 'a/b', title: '晚风', artist: '歌手', streamUrl: '/api/music/stream/a%2Fb' }] : []
    });
  }
});
it('serves malformed data as unavailable and authentication as a distinct safe failure', async () => {
  for (const [raw, status, error] of [
    [{ 'subsonic-response': { status: 'ok', randomSongs: { song: {} } } }, 503, '音乐服务暂不可用'],
    [
      { 'subsonic-response': { status: 'failed', error: { code: 40, message: 'token=secret' } } },
      502,
      '音乐服务认证失败'
    ]
  ] as const) {
    vi.stubGlobal('fetch', async () => Response.json(raw));
    const response = await playlist();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  }
});
it('does not expose fetch exception details through the playlist or stream HTTP route', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new Error('https://music.invalid?u=user&t=secret&s=salt');
  });
  const response = await playlist();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: '音乐服务暂不可用' });
  const audio = await stream({
    params: { id: 'a' },
    request: new Request('http://localhost/api/music/stream/a')
  } as Parameters<typeof stream>[0]);
  expect(audio.status).toBe(503);
  expect(await audio.json()).toEqual({ error: '曲目暂不可播放' });
});

it('turns successful upstream HTML audio into a safe route failure', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('<script>secret upstream content</script>', { headers: { 'content-type': 'text/html' } })
  );
  const response = await stream({
    params: { id: 'a' },
    request: new Request('http://localhost/api/music/stream/a')
  } as Parameters<typeof stream>[0]);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: '曲目暂不可播放' });
});
it('does not serve successful upstream SVG as a same-origin cover', async () => {
  vi.stubGlobal(
    'fetch',
    async () => new Response('<svg onload="alert(1)"/>', { headers: { 'content-type': 'image/svg+xml' } })
  );
  const response = await cover({ params: { id: 'a' } } as Parameters<typeof cover>[0]);
  expect(response.status).toBe(404);
  expect(await response.text()).toBe('');
});
it('retains the media sandbox through the cover and stream routes', async () => {
  const bitmap = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  vi.stubGlobal(
    'fetch',
    async () => new Response(new Uint8Array(bitmap), { headers: { 'content-type': 'image/png' } })
  );
  const image = await cover({ params: { id: 'a' } } as Parameters<typeof cover>[0]);
  expect(image.headers.get('content-security-policy')).toContain('sandbox');
  vi.stubGlobal('fetch', async () => new Response('audio bytes', { headers: { 'content-type': 'audio/mpeg' } }));
  const audio = await stream({
    params: { id: 'a' },
    request: new Request('http://localhost/api/music/stream/a')
  } as Parameters<typeof stream>[0]);
  expect(audio.headers.get('content-security-policy')).toContain('sandbox');
});

it('returns 502 with no-store and media sandbox headers when upstream stream auth fails', async () => {
  vi.stubGlobal('fetch', async () => new Response('unauthorized', { status: 401 }));
  const audio = await stream({
    params: { id: 'a' },
    request: new Request('http://localhost/api/music/stream/a')
  } as Parameters<typeof stream>[0]);
  expect(audio.status).toBe(502);
  expect(audio.headers.get('cache-control')).toBe('private, no-store');
  expect(audio.headers.get('content-security-policy')).toContain('sandbox');
  expect(audio.headers.get('x-content-type-options')).toBe('nosniff');
});
