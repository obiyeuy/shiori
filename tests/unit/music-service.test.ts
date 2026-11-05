import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({
  env: { NAVIDROME_URL: 'https://music.invalid', NAVIDROME_USER: 'test-user', NAVIDROME_PASSWORD: 'test-password' }
}));
import { listSongs } from '../../src/lib/server/music/navidrome';

afterEach(() => vi.unstubAllGlobals());
describe('music playlist transport', () => {
  it('lists valid songs through mocked fetch and sanitizes partial records', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        'subsonic-response': {
          status: 'ok',
          randomSongs: { song: [null, { id: 'a/b', title: '晚风', artist: '歌手' }, { id: 'a/b', title: 'duplicate' }] }
        }
      })
    );
    expect(await listSongs()).toEqual([
      { id: 'a/b', title: '晚风', artist: '歌手', streamUrl: '/api/music/stream/a%2Fb' }
    ]);
  });
  it.each([401, 403, 500])('classifies HTTP failure %s without the response body', async (status) => {
    vi.stubGlobal('fetch', async () => new Response('secret upstream body', { status }));
    await expect(listSongs()).rejects.toMatchObject({
      kind: status === 500 ? 'unavailable' : 'authentication',
      message: status === 500 ? '音乐服务暂不可用' : '音乐服务认证失败'
    });
  });
  it('sanitizes thrown connection/timeout errors', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('https://music.invalid?token=secret', 'TimeoutError');
    });
    await expect(listSongs()).rejects.toMatchObject({ kind: 'unavailable', message: '音乐服务暂不可用' });
  });
  it('rejects invalid JSON instead of returning empty success', async () => {
    vi.stubGlobal('fetch', async () => new Response('broken JSON'));
    await expect(listSongs()).rejects.toMatchObject({ kind: 'invalid-response', message: '音乐服务暂不可用' });
  });
});
