import { RANDOM_PLAYLIST_ID, randomPlaylist, validPlaylistId, type PlaylistSummary } from '../music/types';
export type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  streamUrl: string;
  duration?: number;
  coverUrl?: string;
};
export type MusicState = { track: Track; progress: number; volume: number };
export type MusicPreferences = { playlistId: string; volume: number };
export const MUSIC_STORAGE_KEY = 'personal-site:music:v1';
export const MUSIC_PREFERENCES_KEY = 'personal-site:music:preferences:v1';
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
export function playlistFailureMessage(raw: unknown): string {
  const error = record(raw)?.error;
  return error === '音乐服务认证失败' || error === '音乐服务尚未配置' ? error : '音乐服务暂不可用';
}
function normalizeTrack(value: unknown): Track | null {
  const source = record(value);
  if (
    !source ||
    typeof source.id !== 'string' ||
    !source.id.trim() ||
    typeof source.title !== 'string' ||
    !source.title.trim() ||
    typeof source.artist !== 'string' ||
    !source.artist.trim()
  )
    return null;
  let encodedId: string;
  try {
    encodedId = encodeURIComponent(source.id);
  } catch {
    return null;
  }
  const streamUrl = `/api/music/stream/${encodedId}`;
  if (source.streamUrl !== streamUrl) return null;
  const track: Track = { id: source.id, title: source.title, artist: source.artist, streamUrl };
  if (typeof source.album === 'string') track.album = source.album;
  if (typeof source.duration === 'number' && Number.isFinite(source.duration) && source.duration >= 0)
    track.duration = source.duration;
  if (source.coverUrl === `/api/music/cover/${encodedId}`) track.coverUrl = source.coverUrl;
  return track;
}
export function parsePlaylistResponse(raw: unknown): Track[] {
  const items = record(raw)?.items;
  if (!Array.isArray(items)) throw new Error('音乐服务返回了无效的歌曲列表');
  const seen = new Set<string>();
  const tracks: Track[] = [];
  for (const item of items) {
    const track = normalizeTrack(item);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  return tracks;
}
export function parsePlaylistsResponse(raw: unknown): PlaylistSummary[] {
  const list = record(raw)?.playlists;
  if (!Array.isArray(list)) throw new Error('音乐服务返回了无效的歌单列表');
  const result: PlaylistSummary[] = [randomPlaylist];
  const seen = new Set([RANDOM_PLAYLIST_ID]);
  for (const entry of list) {
    const value = record(entry);
    if (
      !value ||
      !validPlaylistId(value.id) ||
      seen.has(value.id) ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      value.name.length > 200
    )
      continue;
    seen.add(value.id);
    result.push({
      id: value.id,
      name: value.name.trim(),
      ...(Number.isSafeInteger(value.songCount) && Number(value.songCount) >= 0
        ? { songCount: Number(value.songCount) }
        : {})
    });
  }
  return result;
}
export function readMusicPreferences(raw: string | null): MusicPreferences {
  const defaults = { playlistId: RANDOM_PLAYLIST_ID, volume: 1 };
  try {
    const value = record(JSON.parse(raw ?? 'null'));
    return {
      playlistId: validPlaylistId(value?.playlistId) ? value.playlistId : RANDOM_PLAYLIST_ID,
      volume:
        typeof value?.volume === 'number' && Number.isFinite(value.volume) ? Math.min(1, Math.max(0, value.volume)) : 1
    };
  } catch {
    return defaults;
  }
}
export function filterTracks(tracks: Track[], query: string) {
  const term = query.trim().toLocaleLowerCase();
  return term
    ? tracks.filter((track) =>
        [track.title, track.artist, track.album ?? ''].some((text) => text.toLocaleLowerCase().includes(term))
      )
    : tracks;
}
export function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  return `${Math.floor(value / 60)}:${Math.floor(value % 60)
    .toString()
    .padStart(2, '0')}`;
}
export function readMusicState(raw: string | null): MusicState | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    const clean = normalizeTrack(value?.track);
    if (!clean) return null;
    const progress =
      typeof value.progress === 'number' && Number.isFinite(value.progress)
        ? Math.max(0, Math.min(value.progress, clean.duration ?? Number.MAX_SAFE_INTEGER))
        : 0;
    const volume =
      typeof value.volume === 'number' && Number.isFinite(value.volume) ? Math.max(0, Math.min(value.volume, 1)) : 1;
    return { track: clean, progress, volume };
  } catch {
    return null;
  }
}
