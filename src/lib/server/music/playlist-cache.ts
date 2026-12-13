import { listSongs } from './navidrome.js';

type Songs = Awaited<ReturnType<typeof listSongs>>;

/**
 * Every public page mounts the music player, which requests the playlist on load. Share one
 * upstream result per process for a few minutes (and one in-flight request) instead of hitting the
 * music server for 200 random songs on every page view. Failures are never cached.
 */
export function createPlaylistCache(load: () => Promise<Songs> = listSongs, ttlMs = 5 * 60_000) {
  let value: { songs: Songs; expires: number } | undefined;
  let pending: Promise<Songs> | undefined;
  return async function cachedSongs(now = Date.now()): Promise<Songs> {
    if (value && value.expires > now) return value.songs;
    pending ??= load()
      .then((songs) => {
        value = { songs, expires: Date.now() + ttlMs };
        return songs;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}

export const cachedSongs = createPlaylistCache();
