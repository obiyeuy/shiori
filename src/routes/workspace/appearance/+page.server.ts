import { dev } from '$app/environment';
import { fail } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { requireOwner } from '$lib/server/auth/require-owner';
import { siteIdentity } from '$lib/server/workspace/identity';
import {
  readThemeStudio,
  saveThemeStudio,
  savePublicTheme,
  themeStudioConfigSchema
} from '$lib/server/workspace/themes';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  return { theme: siteIdentity().publicTheme, studio: readThemeStudio(), canSave: dev };
};

export const actions: Actions = {
  saveStudio: async (event) => {
    requireOwner(event);
    if (!dev) return fail(403, { error: '仅开发环境支持保存站点配置' });
    const f = await event.request.formData();
    const raw = String(f.get('studioConfig') ?? '');
    let parsed;
    try {
      parsed = themeStudioConfigSchema.parse(JSON.parse(raw));
    } catch (e) {
      // Surface the first validation message only; never echo raw parser errors.
      const issue = e instanceof ZodError ? e.issues[0] : undefined;
      return fail(400, {
        error: issue ? `保存主题失败：${issue.message}` : '保存主题失败，请检查图片地址与字段格式'
      });
    }
    try {
      const saved = await saveThemeStudio(parsed);
      return { success: '主题包与视觉配置已保存', studioConfig: saved };
    } catch {
      return fail(400, { error: '保存主题失败，请稍后重试' });
    }
  },
  savePublic: async (event) => {
    requireOwner(event);
    if (!dev) return fail(403, { error: '仅开发环境支持保存站点配置' });
    const f = await event.request.formData();
    const input = {
      accent: String(f.get('publicAccent') ?? 'purple'),
      hue: Number(f.get('publicHue') ?? 275),
      mode: String(f.get('publicMode') ?? 'system'),
      sceneBackground: f.get('sceneBackground') === 'yes'
    };
    try {
      await savePublicTheme(input);
      return { success: '公开站基础外观已保存', theme: input };
    } catch {
      return fail(400, {
        error: '保存失败，请检查外观设置',
        theme: input
      });
    }
  }
};
