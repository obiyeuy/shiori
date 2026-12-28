import { coverCache } from '$lib/server/music/cover-cache';
export async function GET({ params, request }: { params: { id: string }; request?: Request }) {
  return coverCache.response(params.id, request ?? new Request('http://localhost/api/music/cover'));
}
export const HEAD = GET;
