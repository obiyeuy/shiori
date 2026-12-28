import { RANDOM_PLAYLIST_ID, validPlaylistId, type PlaylistSummary } from '../../music/types.js';
export type TrackSummary = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  coverUrl?: string;
  streamUrl: string;
};
export type MusicServiceErrorKind = 'authentication' | 'unavailable' | 'invalid-response' | 'not-configured';

const errorMessages: Record<MusicServiceErrorKind, string> = {
  authentication: '音乐服务认证失败',
  unavailable: '音乐服务暂不可用',
  'invalid-response': '音乐服务暂不可用',
  'not-configured': '音乐服务尚未配置'
};

export class MusicServiceError extends Error {
  readonly kind: MusicServiceErrorKind;
  constructor(kind: MusicServiceErrorKind) {
    super(errorMessages[kind]);
    this.name = 'MusicServiceError';
    this.kind = kind;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function song(value: unknown): TrackSummary | null {
  const source = record(value);
  if (!source) return null;
  const id = source.id;
  if (typeof id !== 'string' || !id.trim()) return null;
  let encodedId: string;
  try {
    encodedId = encodeURIComponent(id);
  } catch {
    return null;
  }
  const track: TrackSummary = {
    id,
    title: typeof source.title === 'string' && source.title.trim() ? source.title : '未命名曲目',
    artist: typeof source.artist === 'string' && source.artist.trim() ? source.artist : '未知艺术家',
    streamUrl: `/api/music/stream/${encodedId}`
  };
  if (typeof source.album === 'string') track.album = source.album;
  if (typeof source.duration === 'number' && Number.isFinite(source.duration) && source.duration >= 0)
    track.duration = source.duration;
  if (typeof source.coverArt === 'string' && source.coverArt.trim()) track.coverUrl = `/api/music/cover/${encodedId}`;
  return track;
}

function envelopeFrom(raw: unknown): Record<string, unknown> {
  const root = record(raw);
  const envelope = record(root?.['subsonic-response']);
  if (!envelope) throw new MusicServiceError('invalid-response');
  if (envelope.status !== 'ok') {
    const error = record(envelope.error);
    if (envelope.status === 'failed' && error?.code === 40) throw new MusicServiceError('authentication');
    throw new MusicServiceError('unavailable');
  }
  return envelope;
}

function songs(rawSongs: unknown): TrackSummary[] {
  if (rawSongs === undefined) return [];
  if (!Array.isArray(rawSongs)) throw new MusicServiceError('invalid-response');
  const seen = new Set<string>();
  const tracks: TrackSummary[] = [];
  for (const item of rawSongs) {
    const track = song(item);
    if (!track || seen.has(track.id)) continue;
    seen.add(track.id);
    tracks.push(track);
  }
  return tracks;
}

export function parseRandomSongsResponse(raw: unknown): TrackSummary[] {
  const randomSongs = record(envelopeFrom(raw).randomSongs);
  if (!randomSongs) throw new MusicServiceError('invalid-response');
  return songs(randomSongs.song);
}

export function parsePublicPlaylistsResponse(raw: unknown): PlaylistSummary[] {
  const playlists = record(envelopeFrom(raw).playlists);
  if (!playlists) throw new MusicServiceError('invalid-response');
  if (playlists.playlist === undefined) return [];
  if (!Array.isArray(playlists.playlist)) throw new MusicServiceError('invalid-response');
  const seen = new Set<string>();
  const result: PlaylistSummary[] = [];
  for (const item of playlists.playlist) {
    const value = record(item);
    if (
      !value ||
      value.public !== true ||
      !validPlaylistId(value.id) ||
      value.id === RANDOM_PLAYLIST_ID ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      value.name.length > 200 ||
      seen.has(value.id)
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

export function parseSavedPlaylistResponse(raw: unknown, id: string): TrackSummary[] {
  const playlist = record(envelopeFrom(raw).playlist);
  // Recheck visibility on every fresh playlist response, even if the catalog is cached.
  if (!playlist || playlist.id !== id || playlist.public !== true) throw new MusicServiceError('unavailable');
  return songs(playlist.entry);
}
