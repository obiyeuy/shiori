import { error } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { EditorService } from '$lib/server/content/editor';
import { requireOwner } from '$lib/server/auth/require-owner';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async (event) => {
  requireOwner(event);
  const id = event.url.searchParams.get('id');
  if (!id) throw error(400, '缺少内容 ID');
  try {
    return new Response(
      await new EditorService(getDb()).exportMarkdown(id, event.url.searchParams.get('version') ?? 'draft'),
      {
        headers: {
          'content-type': 'text/markdown; charset=utf-8',
          'content-disposition': 'attachment; filename="content.md"'
        }
      }
    );
  } catch (cause) {
    if (cause instanceof Error && cause.message === '版本不存在') throw error(404, '版本不存在');
    throw cause;
  }
};
