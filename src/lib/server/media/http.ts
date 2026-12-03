import type { RequestEvent } from '@sveltejs/kit';
import { getDb } from '../db/client.js';
import { MediaService } from './service.js';

export async function serveMedia(event: RequestEvent, privateRoute: boolean) {
  if (privateRoute && !event.locals.owner) return new Response('请先登录', { status: 401 });
  try {
    const file = await new MediaService(getDb()).authorizeMedia(
      privateRoute,
      event.params.key!,
      event.url.searchParams.get('variant') ?? 'display'
    );
    return new Response(null, {
      status: 307,
      headers: {
        location: file.url,
        'cache-control': privateRoute ? 'private, no-store' : 'public, max-age=300',
        'referrer-policy': 'no-referrer'
      }
    });
  } catch {
    return new Response('图片不存在或尚未迁移到图床', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
}
