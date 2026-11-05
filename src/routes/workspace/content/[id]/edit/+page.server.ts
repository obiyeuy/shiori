import { getDb } from '$lib/server/db/client';
import { EditorService } from '$lib/server/content/editor';
import { listCoverMedia } from '$lib/server/media/picker';
import { requireOwner } from '$lib/server/auth/require-owner';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const db = getDb();
  const editor = new EditorService(db);
  const content = await editor.read(event.params.id).catch((cause) => {
    if (cause instanceof Error && cause.message === '内容不存在') throw error(404, '内容不存在');
    throw cause;
  });
  const history = await editor.history(event.params.id);
  let importWarnings: string[] = [];
  const receipt = event.cookies.get('content-import');
  if (receipt) {
    event.cookies.delete('content-import', { path: `/workspace/content/${event.params.id}/edit` });
    try {
      const imported = JSON.parse(receipt);
      if (imported.id === event.params.id && Array.isArray(imported.warnings))
        importWarnings = imported.warnings
          .filter((warning: unknown): warning is string => typeof warning === 'string' && warning.length <= 300)
          .slice(0, 5);
    } catch {
      /* Ignore an expired or malformed flash message. */
    }
  }
  const tags = (await db.query('SELECT id,name FROM tags WHERE deleted_at IS NULL ORDER BY name')).rows as {
    id: string;
    name: string;
  }[];
  const series =
    (
      await db.query(
        'SELECT s.name,s.kind FROM series s JOIN series_members m ON m.series_id=s.id WHERE m.content_id=$1',
        [event.params.id]
      )
    ).rows
      .map((row) => `${row.name}（${row.kind === 'collection' ? '合集' : '系列'}）`)
      .join('、') || null;
  const mediaPage = await listCoverMedia(db, event.params.id, content.payload.cover ?? '');
  return {
    id: event.params.id,
    ...content,
    history,
    importWarnings,
    tags,
    series,
    media: mediaPage.items,
    mediaHasMore: mediaPage.hasMore,
    mediaNextOffset: mediaPage.nextOffset,
    currentCover: mediaPage.currentCover
  };
};
