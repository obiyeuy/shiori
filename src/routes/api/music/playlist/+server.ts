import { json } from '@sveltejs/kit';
import { MusicServiceError } from '$lib/server/music/navidrome';
import { cachedSongs } from '$lib/server/music/playlist-cache';
export async function GET() {
  try {
    return json({ items: await cachedSongs() }, { headers: { 'cache-control': 'private, max-age=60' } });
  } catch (e) {
    const error = e instanceof MusicServiceError ? e : new MusicServiceError('unavailable');
    return json({ error: error.message }, { status: error.kind === 'authentication' ? 502 : 503 });
  }
}
