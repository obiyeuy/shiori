import { describe, expect, it } from 'vitest';
import { filterTracks, readMusicState, formatTime } from '../../src/lib/client/music';

const track = {
  id: 'song/1',
  title: '晚风',
  artist: '歌手',
  album: '夏天',
  streamUrl: '/api/music/stream/song%2F1',
  duration: 180
};
describe('music state', () => {
  it('searches title, artist and album, retaining source order', () => {
    const tracks = [track, { ...track, id: 'other', title: '清晨', artist: '另一位', album: '冬天' }];
    expect(filterTracks(tracks, ' 夏天 ')).toEqual([track]);
    expect(filterTracks(tracks, '歌手')).toEqual([track]);
    expect(filterTracks(tracks, '不存在')).toEqual([]);
    expect(filterTracks(tracks, '')).toEqual(tracks);
  });
  it('restores a local track with bounded progress and volume', () => {
    expect(readMusicState(JSON.stringify({ track, progress: 900, volume: 2 }))).toEqual({
      track,
      progress: 180,
      volume: 1
    });
    expect(readMusicState(JSON.stringify({ track, progress: -5, volume: -1 }))).toEqual({
      track,
      progress: 0,
      volume: 0
    });
  });
  it('rejects malformed or external persisted stream URLs', () => {
    expect(readMusicState('broken')).toBeNull();
    expect(
      readMusicState(
        JSON.stringify({ track: { ...track, streamUrl: 'https://example.com/a' }, progress: 2, volume: 0.5 })
      )
    ).toBeNull();
    expect(readMusicState(JSON.stringify({ track: { ...track, title: 4 } }))).toBeNull();
  });
  it('formats unknown times safely', () => {
    expect(formatTime(NaN)).toBe('0:00');
    expect(formatTime(-2)).toBe('0:00');
    expect(formatTime(125.9)).toBe('2:05');
  });
});
