import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { readPublicTheme } from '$lib/server/workspace/identity';
import { WorkspaceService } from '$lib/server/workspace/service';
import { readThemeStudio, saveThemeStudio, themeStudioConfigSchema } from '$lib/server/workspace/themes';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const db = getDb();
  const [themeRow, studio, mediaRows] = await Promise.all([
    db.query("SELECT value FROM site_settings WHERE key='public_theme'").then((r) => r.rows[0]),
    readThemeStudio(db),
    db
      .query<{
        key: string;
        name: string;
        remote_url: string | null;
        width: number | null;
        height: number | null;
      }>(
        `SELECT m.key, m.name, v.remote_url, m.width, m.height
         FROM media m
         LEFT JOIN media_variants v ON v.media_key = m.key AND v.variant = 'display'
         WHERE m.state = 'ready'
         ORDER BY m.created_at DESC
         LIMIT 48`
      )
      .then((r) => r.rows)
      .catch(() => [])
  ]);

  return {
    theme: readPublicTheme(themeRow?.value),
    studio,
    libraryMedia: mediaRows.map((m) => ({
      key: m.key,
      name: m.name,
      url: m.remote_url && m.remote_url.startsWith('https://') ? m.remote_url : `/media/private/${m.key}?variant=display`,
      previewUrl: m.remote_url && m.remote_url.startsWith('https://') ? m.remote_url : `/media/private/${m.key}?variant=display`,
      width: m.width,
      height: m.height
    }))
  };
};

export const actions: Actions = {
  saveStudio: async (event) => {
    requireOwner(event);
    const f = await event.request.formData();
    const raw = String(f.get('studioConfig') ?? '');
    try {
      const parsed = themeStudioConfigSchema.parse(JSON.parse(raw));
      const saved = await saveThemeStudio(getDb(), parsed);
      return { success: '主题包与视觉配置已保存', studioConfig: saved };
    } catch (e) {
      return fail(400, {
        error: e instanceof Error ? `保存主题失败：${e.message}` : '保存主题失败，请检查图片地址与字段格式'
      });
    }
  },
  savePublic: async (event) => {
    const owner = requireOwner(event);
    const f = await event.request.formData();
    const input = {
      accent: String(f.get('publicAccent') ?? 'purple'),
      hue: Number(f.get('publicHue') ?? 275),
      mode: String(f.get('publicMode') ?? 'system'),
      sceneBackground: f.get('sceneBackground') === 'yes'
    };
    try {
      await new WorkspaceService(getDb()).savePublicTheme(owner, input);
      return { success: '公开站基础外观已保存', theme: input };
    } catch (e) {
      return fail(400, {
        error: e instanceof Error && e.message.includes('重新认证') ? e.message : '保存失败，请检查外观设置',
        theme: input
      });
    }
  }
};
