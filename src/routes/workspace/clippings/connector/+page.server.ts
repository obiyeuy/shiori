import { fail } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { createImportToken, revokeImportToken } from '$lib/server/clippings/auth';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  const owner = requireOwner(event);
  const tokens = (
    await getDb().query(
      'SELECT id,name,created_at,expires_at,last_used_at,revoked_at FROM clipping_import_tokens WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',
      [owner.userId]
    )
  ).rows as {
    id: string;
    name: string;
    created_at: Date;
    expires_at: Date;
    last_used_at: Date | null;
    revoked_at: Date | null;
  }[];
  return { tokens, siteUrl: runtimeConfigFromEnv().publicSiteUrl, reauthenticatedAt: owner.reauthenticatedAt };
};
export const actions: Actions = {
  create: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData();
    try {
      return {
        created: await createImportToken(getDb(), owner, String(form.get('name') || '我的浏览器')),
        message: '配对信息已生成，请复制到脚本设置；完整令牌仅显示这一次'
      };
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '创建配对失败' });
    }
  },
  revoke: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData();
    try {
      await revokeImportToken(getDb(), owner, String(form.get('id')));
      return { message: '此设备的导入权限已撤销' };
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '撤销失败' });
    }
  }
};
