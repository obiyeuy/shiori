import { fail, redirect, error, type RequestEvent } from '@sveltejs/kit';
import { getDb } from '../db/client';
import { requireOwner } from '../auth/require-owner';
import { WorkspaceService } from './service';
export async function loadGroups(event: RequestEvent, kind: 'series' | 'collection') {
  requireOwner(event);
  const groups = (
    await getDb().query<{
      id: string;
      name: string;
      description: string;
      cover: string | null;
      status: string;
      archived: boolean;
      members: string[];
      sort_order: string;
    }>(
      "SELECT s.*,COALESCE((SELECT json_agg(m.content_id ORDER BY position) FROM series_members m WHERE m.series_id=s.id),'[]') members FROM series s WHERE kind=$1 ORDER BY archived,name",
      [kind]
    )
  ).rows;
  const editing = event.url.searchParams.get('edit');
  if (editing && editing !== 'new' && !groups.some((g) => g.id === editing)) error(404, '未找到此项目');
  const content = editing
    ? (
        await getDb().query<{ id: string; title: string }>(
          "SELECT c.id,COALESCE(d.payload->>'title','未命名内容') title FROM content_items c LEFT JOIN drafts d ON d.content_id=c.id WHERE c.type IN ('article','note') ORDER BY title,c.id"
        )
      ).rows
    : [];
  return { groups, content, editing, kind };
}
export async function saveGroup(event: RequestEvent, kind: 'series' | 'collection') {
  const owner = requireOwner(event),
    f = await event.request.formData();
  const input = {
    id: String(f.get('id') ?? '') || undefined,
    name: String(f.get('name') ?? ''),
    description: String(f.get('description') ?? ''),
    cover: String(f.get('cover') ?? '') || null,
    status: String(f.get('status') ?? 'draft'),
    archived: f.get('archived') === 'yes',
    members: f.getAll('member').map(String),
    kind,
    sortOrder: kind === 'series' ? 'manual' : String(f.get('sortOrder') ?? 'newest')
  };
  try {
    await new WorkspaceService(getDb()).saveSeries(owner, input);
  } catch (e) {
    return fail(400, { error: e instanceof Error ? e.message : '保存失败', input });
  }
  redirect(303, kind === 'series' ? '/workspace/series' : '/workspace/collections');
}
