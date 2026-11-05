import { json } from '@sveltejs/kit';
import { MusicServiceError, listSongs } from '$lib/server/music/navidrome';
export async function GET() {
  try {
    return json({ items: await listSongs() }, { headers: { 'cache-control': 'private, max-age=60' } });
  } catch (e) {
    const error = e instanceof MusicServiceError ? e : new MusicServiceError('unavailable');
    return json({ error: error.message }, { status: error.kind === 'authentication' ? 502 : 503 });
  }
}
