import { fail, redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { EditorService } from '$lib/server/content/editor';
import { ContentRepository } from '$lib/server/content/repository';
import { contentTypes, type ContentType } from '$lib/server/content/types';
import { requireOwner } from '$lib/server/auth/require-owner';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const result = await getDb().query<{
    id: string;
    type: string;
    public_version_id: string | null;
    title: string;
    updated_at: Date | null;
  }>(
    `SELECT c.id,c.type,c.public_version_id,COALESCE(NULLIF(btrim(d.payload->>'title'),''),CASE WHEN c.type='moment' THEN NULLIF(left(btrim(d.payload->>'body'),60),'') END,'未命名内容') title,d.updated_at FROM content_items c LEFT JOIN drafts d ON d.content_id=c.id WHERE NOT c.archived ORDER BY d.updated_at DESC NULLS LAST,c.id LIMIT 20`
  );
  return { items: result.rows };
};
export const actions: Actions = {
  default: async (event) => {
    requireOwner(event);
    const form = await event.request.formData();
    const type = String(form.get('type')) as ContentType;
    if (!contentTypes.includes(type)) return fail(400, { error: '无效内容类型' });
    let id: string;
    try {
      if (form.get('action') === 'create') {
        const repo = new ContentRepository(getDb());
        id = await repo.createContent(type);
        await repo.saveDraft(
          id,
          { slug: `draft-${id.slice(0, 8)}`, commentsEnabled: ['article', 'note', 'project'].includes(type) },
          0
        );
      } else {
        const file = form.get('file');
        if (!(file instanceof File)) return fail(400, { error: '请选择 Markdown 文件' });
        if (!file.name.toLowerCase().endsWith('.md') || file.size > 1024 * 1024)
          return fail(400, { error: '仅接受不超过 1 MiB 的 UTF-8 .md' });
        const imported = await new EditorService(getDb()).importMarkdown(
          Buffer.from(await file.arrayBuffer()),
          file.name,
          type
        );
        id = imported.id;
        event.cookies.set('content-import', JSON.stringify(imported), {
          path: `/workspace/content/${id}/edit`,
          httpOnly: true,
          sameSite: 'strict',
          secure: event.url.protocol === 'https:',
          maxAge: 300
        });
      }
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '导入失败' });
    }
    throw redirect(303, `/workspace/content/${id}/edit`);
  }
};
