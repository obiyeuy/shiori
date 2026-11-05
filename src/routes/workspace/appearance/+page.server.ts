import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { readPublicTheme } from '$lib/server/workspace/identity';
import { WorkspaceService } from '$lib/server/workspace/service';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const row = (await getDb().query("SELECT value FROM site_settings WHERE key='public_theme'")).rows[0];
  return { theme: readPublicTheme(row?.value) };
};

export const actions: Actions = {
  default: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    const input = {
      accent: String(f.get('publicAccent') ?? 'purple'),
      hue: Number(f.get('publicHue') ?? 275),
      mode: String(f.get('publicMode') ?? 'system'),
      sceneBackground: f.get('sceneBackground') === 'yes'
    };
    try {
      await new WorkspaceService(getDb()).savePublicTheme(owner, input);
      return { success: '公开外观已保存', theme: input };
    } catch (e) {
      return fail(400, {
        error: e instanceof Error && e.message.includes('重新认证') ? e.message : '保存失败，请检查外观设置',
        theme: input
      });
    }
  }
};
