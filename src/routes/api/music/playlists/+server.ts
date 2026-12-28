import { json } from '@sveltejs/kit';
import { musicCatalog } from '$lib/server/music/catalog-cache';
import { MusicServiceError } from '$lib/server/music/playlist';

export async function GET() {
  try {
    return json({ playlists: await musicCatalog.playlists() }, { headers: { 'cache-control': 'private, max-age=60' } });
  } catch (e) {
    const error = e instanceof MusicServiceError ? e : new MusicServiceError('unavailable');
    return json(
      { error: error.message },
      { status: error.kind === 'authentication' ? 502 : 503, headers: { 'cache-control': 'private, no-store' } }
    );
  }
}
