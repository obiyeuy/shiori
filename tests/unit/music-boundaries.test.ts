import { describe, expect, it } from 'vitest';
import { MusicServiceError, parseRandomSongsResponse } from '../../src/lib/server/music/playlist';
import { parsePlaylistResponse, playlistFailureMessage, readMusicState } from '../../src/lib/client/music';

const envelope = (song: unknown) => ({ 'subsonic-response': { status: 'ok', randomSongs: { song } } });

describe('music response boundaries', () => {
  it('only shows known safe playlist errors and does not treat every gateway failure as authentication', () => {
    expect(playlistFailureMessage({ error: '音乐服务认证失败' })).toBe('音乐服务认证失败');
    expect(playlistFailureMessage({ error: '音乐服务尚未配置' })).toBe('音乐服务尚未配置');
    for (const body of [null, { error: 'https://upstream.invalid?token=secret' }, { error: 42 }])
      expect(playlistFailureMessage(body)).toBe('音乐服务暂不可用');
  });
  it('filters malformed server songs, keeps order, and deduplicates ids', () => {
    expect(
      parseRandomSongsResponse(
        envelope([
          { id: 'song/1', title: '晚风', artist: '歌手', album: '夏天', duration: 180.5, coverArt: 'art-1' },
          { id: 'song/1', title: '重复', artist: '重复' },
          { id: 'song/2', title: '', artist: '', duration: -1 },
          { id: '', title: '无效', artist: '无效' },
          { title: '缺少 ID', artist: '无效' },
          { id: '\uD800', title: '非法编码', artist: '无效' },
          null,
          '坏记录'
        ])
      )
    ).toEqual([
      {
        id: 'song/1',
        title: '晚风',
        artist: '歌手',
        album: '夏天',
        duration: 180.5,
        coverUrl: '/api/music/cover/song%2F1',
        streamUrl: '/api/music/stream/song%2F1'
      },
      { id: 'song/2', title: '未命名曲目', artist: '未知艺术家', streamUrl: '/api/music/stream/song%2F2' }
    ]);
  });

  it('treats a valid empty song list as empty and rejects malformed envelopes', () => {
    expect(parseRandomSongsResponse(envelope(undefined))).toEqual([]);
    for (const raw of [null, {}, envelope({}), envelope('bad')]) {
      expect(() => parseRandomSongsResponse(raw)).toThrow(MusicServiceError);
    }
    const auth = () => ({ 'subsonic-response': { status: 'failed', error: { code: 40, message: 'credentials' } } });
    try {
      parseRandomSongsResponse(auth());
      throw new Error('expected authentication failure');
    } catch (error) {
      expect(error).toMatchObject({ kind: 'authentication', message: '音乐服务认证失败' });
    }
    try {
      parseRandomSongsResponse({ 'subsonic-response': { status: 'failed', error: { code: 50, message: 'upstream' } } });
      throw new Error('expected service failure');
    } catch (error) {
      expect(error).toMatchObject({ kind: 'unavailable', message: '音乐服务暂不可用' });
    }
  });

  it('requires a valid local playlist response and drops unsafe partial tracks', () => {
    expect(
      parsePlaylistResponse({
        items: [
          {
            id: 'song/1',
            title: '晚风',
            artist: '歌手',
            duration: 0,
            streamUrl: '/api/music/stream/song%2F1',
            coverUrl: 'https://evil.example/art'
          },
          { id: 'song/1', title: '重复', artist: '重复', streamUrl: '/api/music/stream/song%2F1' },
          { id: 'song/2', title: '清晨', artist: '歌手', streamUrl: 'https://evil.example/song' },
          { id: 'song/3', title: 4, artist: '歌手', streamUrl: '/api/music/stream/song%2F3' }
        ]
      })
    ).toEqual([{ id: 'song/1', title: '晚风', artist: '歌手', duration: 0, streamUrl: '/api/music/stream/song%2F1' }]);
    expect(() => parsePlaylistResponse({ items: {} })).toThrow();
    expect(
      parsePlaylistResponse({
        items: [{ id: '\uD800', title: '非法编码', artist: '无效', streamUrl: '/api/music/stream/bad' }]
      })
    ).toEqual([]);
  });

  it('keeps saved-track compatibility while rejecting unsafe local state', () => {
    expect(
      readMusicState(
        JSON.stringify({
          track: { id: 'song/1', title: '晚风', artist: '歌手', duration: 0, streamUrl: '/api/music/stream/song%2F1' },
          progress: 2,
          volume: 0.5
        })
      )
    ).toMatchObject({ progress: 0 });
    expect(
      readMusicState(
        JSON.stringify({
          track: { id: 'song/1', title: '晚风', artist: '歌手', streamUrl: 'https://evil.example/song' }
        })
      )
    ).toBeNull();
  });
});
