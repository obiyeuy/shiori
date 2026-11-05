import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { WorkspaceService } from '$lib/server/workspace/service';
import type { PageServerLoad, Actions } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  return {
    tags: (
      await getDb().query<{ id: string; name: string; count: number }>(
        `SELECT t.id,t.name,(SELECT count(DISTINCT refs.id)::int FROM (SELECT d.content_id id FROM drafts d WHERE d.payload->'tags' ? t.id::text UNION SELECT c.id FROM content_items c JOIN version_tags vt ON vt.version_id=c.public_version_id WHERE vt.tag_id=t.id) refs) count FROM tags t WHERE t.deleted_at IS NULL ORDER BY t.name`
      )
    ).rows
  };
};
export const actions: Actions = {
  default: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData(),
      input = { id: String(f.get('id') ?? '') || undefined, name: String(f.get('name') ?? '') };
    try {
      const service = new WorkspaceService(getDb());
      if (f.get('operation') === 'delete') {
        if (!input.id) throw new Error();
        await service.deleteTag(owner, input.id);
        return { success: '标签已删除，内容和历史版本已保留' };
      }
      await service.saveTag(owner, input);
      return { success: '标签已保存，已有关联保持不变' };
    } catch {
      return fail(400, { error: '操作失败，请检查名称是否为空、重复，或标签是否仍存在', input });
    }
  }
};
