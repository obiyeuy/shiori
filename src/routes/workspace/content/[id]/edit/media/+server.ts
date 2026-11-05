import { error, json } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { EditorService } from '$lib/server/content/editor';
import { listCoverMedia } from '$lib/server/media/picker';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
  requireOwner(event);
  const params = event.url.searchParams;
  const offset = Number(params.get('offset') ?? 0);
  const mime = params.get('mime') ?? 'all';
  const authorization = params.get('authorization') ?? 'all';
  const sort = params.get('sort') ?? 'recent';
  const categories = params.getAll('category');
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !['all', 'image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime) ||
    !['all', 'authorized', 'pending'].includes(authorization) ||
    !['recent', 'name'].includes(sort) ||
    categories.some((value) => !['cover', 'content', 'uncategorized'].includes(value))
  )
    throw error(400, '媒体筛选参数无效');
  const db = getDb();
  const content = await new EditorService(db).read(event.params.id).catch((cause) => {
    if (cause instanceof Error && cause.message === '内容不存在') throw error(404, '内容不存在');
    throw cause;
  });
  return json(
    await listCoverMedia(db, event.params.id, content.payload.cover ?? '', {
      query: params.get('q') ?? '',
      mime,
      authorization,
      categories,
      sort,
      offset
    }),
    { headers: { 'cache-control': 'private, no-store' } }
  );
};
