import { coverSong } from '$lib/server/music/navidrome';
export async function GET({ params }) {
  try {
    return await coverSong(params.id);
  } catch {
    return new Response(null, { status: 503 });
  }
}
