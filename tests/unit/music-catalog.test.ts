import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('$env/dynamic/private', () => ({ env: {} }));
import { createMusicCatalog } from '../../src/lib/server/music/catalog-cache';
import { parsePublicPlaylistsResponse, parseSavedPlaylistResponse } from '../../src/lib/server/music/playlist';
import { parsePlaylistsResponse, readMusicPreferences } from '../../src/lib/client/music';

const envelope = (value: object) => ({ 'subsonic-response': { status: 'ok', ...value } });
const song = { id: 'one', title: '曲目一', artist: '测试', streamUrl: '/api/music/stream/one' };
afterEach(() => {
  vi.useRealTimers();
});

describe('public music playlists', () => {
  it('exposes only explicitly public, valid and deduplicated playlist summaries', () => {
    const raw = envelope({
      playlists: {
        playlist: [
          {
            id: 'smart-one',
            name: ' 智能歌单 ',
            public: true,
            songCount: 2,
            owner: 'private-owner',
            comment: 'private',
            coverArt: 'https://internal.invalid'
          },
          { id: 'smart-one', name: 'duplicate', public: true },
          { id: 'private', name: '私密标题', public: false },
          { id: 'unknown', name: '未标记可见性' },
          { id: 'https://internal.invalid', name: 'bad', public: true },
          { id: 'random', name: 'reserved', public: true },
          null
        ]
      }
    });
    expect(parsePublicPlaylistsResponse(raw)).toEqual([{ id: 'smart-one', name: '智能歌单', songCount: 2 }]);
    expect(parsePublicPlaylistsResponse(envelope({ playlists: {} }))).toEqual([]);
    expect(() => parsePublicPlaylistsResponse(envelope({ playlists: { playlist: {} } }))).toThrow();
    expect(() => parsePublicPlaylistsResponse(envelope({}))).toThrow();
  });
  it('rechecks saved playlist identity and visibility and preserves a valid empty playlist', () => {
    const playlist = { id: 'smart-one', public: true, entry: [song, song, null] };
    expect(parseSavedPlaylistResponse(envelope({ playlist }), 'smart-one')).toEqual([song]);
    expect(parseSavedPlaylistResponse(envelope({ playlist: { ...playlist, entry: undefined } }), 'smart-one')).toEqual(
      []
    );
    for (const override of [{ public: false }, { public: undefined }, { id: 'different' }, { entry: {} }])
      expect(() =>
        parseSavedPlaylistResponse(envelope({ playlist: { ...playlist, ...override } }), 'smart-one')
      ).toThrow();
  });
  it('isolates cached queues, deduplicates concurrent requests and retries failures after expiry', async () => {
    vi.useFakeTimers();
    const catalogLoad = vi.fn().mockResolvedValue([
      { id: 'a', name: '歌单甲' },
      { id: 'b', name: '歌单乙' }
    ]);
    const songsLoad = vi
      .fn()
      .mockResolvedValueOnce([song])
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([song]);
    const randomLoad = vi.fn().mockResolvedValue([song]);
    const catalog = createMusicCatalog(catalogLoad, songsLoad, randomLoad, 1000);
    expect(await catalog.playlists()).toHaveLength(3);
    const [a, same] = await Promise.all([catalog.songs('a'), catalog.songs('a')]);
    expect(a).toBe(same);
    expect(await catalog.songs('b')).toEqual([]);
    expect(songsLoad.mock.calls).toEqual([['a'], ['b']]);
    await expect(catalog.songs('private')).rejects.toThrow('音乐服务暂不可用');
    await expect(catalog.songs('../private')).rejects.toThrow();
    expect(songsLoad).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1001);
    await expect(catalog.songs('a')).rejects.toThrow('offline');
    expect(await catalog.songs('a')).toEqual([song]);
    expect(await catalog.songs('random')).toEqual([song]);
    expect(songsLoad).toHaveBeenCalledTimes(4);
    catalogLoad.mockResolvedValue([]);
    await vi.advanceTimersByTimeAsync(1001);
    await expect(catalog.songs('a')).rejects.toThrow();
    expect(songsLoad).toHaveBeenCalledTimes(4);
  });
  it('keeps random listening available when catalog lookup fails and does not cache catalog failures', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    const catalog = createMusicCatalog(load, vi.fn(), async () => [song]);
    await expect(catalog.playlists()).rejects.toThrow('offline');
    expect(await catalog.songs('random')).toEqual([song]);
    expect(await catalog.playlists()).toEqual([{ id: 'random', name: '随心听' }]);
  });
  it('validates client catalogs and safely restores playlist and volume without requiring a saved track', () => {
    expect(
      parsePlaylistsResponse({
        playlists: [
          { id: 'a', name: '早晨', upstream: 'hidden' },
          { id: 'a', name: 'duplicate' },
          { id: '/bad', name: 'bad' }
        ]
      })
    ).toEqual([
      { id: 'random', name: '随心听' },
      { id: 'a', name: '早晨' }
    ]);
    expect(() => parsePlaylistsResponse({ playlists: {} })).toThrow();
    expect(readMusicPreferences('{broken')).toEqual({ playlistId: 'random', volume: 1 });
    expect(readMusicPreferences(JSON.stringify({ playlistId: 'a', volume: 2 }))).toEqual({
      playlistId: 'a',
      volume: 1
    });
    expect(readMusicPreferences(JSON.stringify({ playlistId: 'https://internal.invalid', volume: -1 }))).toEqual({
      playlistId: 'random',
      volume: 0
    });
  });
});
