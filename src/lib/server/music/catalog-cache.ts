import { listPublicPlaylists, listSongs, playlistSongs } from './navidrome.js';
import { MusicServiceError, type TrackSummary } from './playlist.js';
import { RANDOM_PLAYLIST_ID, randomPlaylist, validPlaylistId, type PlaylistSummary } from '../../music/types.js';

function cached<T>(load: () => Promise<T>, ttlMs: number) {
  let value: { data: T; expires: number } | undefined;
  let pending: Promise<T> | undefined;
  return () => {
    if (value && Date.now() < value.expires) return Promise.resolve(value.data);
    pending ??= load()
      .then((data) => {
        value = { data, expires: Date.now() + ttlMs };
        return data;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}

export function createMusicCatalog(
  loadCatalog: () => Promise<PlaylistSummary[]> = listPublicPlaylists,
  loadPlaylist: (id: string) => Promise<TrackSummary[]> = playlistSongs,
  loadRandom: () => Promise<TrackSummary[]> = listSongs,
  ttlMs = 5 * 60_000
) {
  const catalog = cached(loadCatalog, ttlMs);
  const random = cached(loadRandom, ttlMs);
  const queues = new Map<string, () => Promise<TrackSummary[]>>();
  return {
    playlists: async () => [randomPlaylist, ...(await catalog())],
    songs: async (id: string) => {
      if (id === RANDOM_PLAYLIST_ID) return random();
      if (!validPlaylistId(id)) throw new MusicServiceError('unavailable');
      const available = await catalog();
      for (const key of queues.keys()) if (!available.some((item) => item.id === key)) queues.delete(key);
      if (!available.some((item) => item.id === id)) throw new MusicServiceError('unavailable');
      let queue = queues.get(id);
      if (!queue) {
        // Bound process memory even when an upstream account has many public playlists.
        if (queues.size >= 32) queues.delete(queues.keys().next().value!);
        queue = cached(() => loadPlaylist(id), ttlMs);
        queues.set(id, queue);
      }
      return queue();
    }
  };
}

export const musicCatalog = createMusicCatalog();
