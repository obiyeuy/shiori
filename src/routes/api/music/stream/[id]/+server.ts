import { json } from '@sveltejs/kit';
import { MusicServiceError, mediaSecurityHeaders, streamSong } from '$lib/server/music/navidrome';
export async function GET({ params, request }) {
  try {
    return await streamSong(params.id, request);
  } catch (e) {
    const error = e instanceof MusicServiceError && e.kind === 'not-configured' ? e.message : '曲目暂不可播放';
    return json(
      { error },
      {
        status: e instanceof MusicServiceError && e.kind === 'authentication' ? 502 : 503,
        headers: { 'cache-control': 'private, no-store', ...mediaSecurityHeaders }
      }
    );
  }
}
