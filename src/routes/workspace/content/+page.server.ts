import { error, fail, redirect } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { WorkspaceService } from '$lib/server/workspace/service';
import type { PageServerLoad, Actions } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const q = event.url.searchParams;
  const page = Number(q.get('page') ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) error(400, '筛选条件无效');
  const filter = {
    type: q.get('type') || undefined,
    published: q.get('published') || undefined,
    archived: q.get('archived') || 'no',
    schedule: q.get('schedule') || undefined,
    editing: q.get('editing') || undefined,
    tags: q.getAll('tag'),
    q: q.get('q') ?? '',
    page
  };
  try {
    return {
      tags: (
        await getDb().query<{ id: string; name: string }>(
          'SELECT id,name FROM tags WHERE deleted_at IS NULL ORDER BY name'
        )
      ).rows,
      ...(await new WorkspaceService(getDb()).contents(filter)),
      filter
    };
  } catch {
    error(400, '筛选条件无效');
  }
};
export const actions: Actions = {
  create: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    let id;
    try {
      id = await new WorkspaceService(getDb()).create(owner, String(f.get('type')));
    } catch {
      return fail(400, { error: '创建失败，请检查类型后重试' });
    }
    redirect(303, `/workspace/content/${id}/edit`);
  },
  archive: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    try {
      await new WorkspaceService(getDb()).archive(owner, String(f.get('id')), f.get('archived') === 'yes');
      return { success: '归档设置已保存，公开状态保持不变' };
    } catch {
      return fail(400, { error: '归档未成功，请刷新后重试' });
    }
  }
};
