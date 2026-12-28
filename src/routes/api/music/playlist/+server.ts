import { json } from '@sveltejs/kit';
import { MusicServiceError } from '$lib/server/music/navidrome';
import { cachedSongs } from '$lib/server/music/playlist-cache';
import { musicCatalog } from '$lib/server/music/catalog-cache';
import { RANDOM_PLAYLIST_ID, validPlaylistId } from '$lib/music/types';
import type { RequestHandler } from './$types';
export async function GET(event?: Pick<Parameters<RequestHandler>[0], 'url'>) {
  const id = event?.url.searchParams.get('id') ?? RANDOM_PLAYLIST_ID;
  if (!validPlaylistId(id))
    return json({ error: '无效歌单' }, { status: 400, headers: { 'cache-control': 'private, no-store' } });
  try {
    return json(
      { items: id === RANDOM_PLAYLIST_ID ? await cachedSongs() : await musicCatalog.songs(id) },
      { headers: { 'cache-control': 'private, max-age=60' } }
    );
  } catch (e) {
    const error = e instanceof MusicServiceError ? e : new MusicServiceError('unavailable');
    return json(
      { error: error.message },
      { status: error.kind === 'authentication' ? 502 : 503, headers: { 'cache-control': 'private, no-store' } }
    );
  }
}
