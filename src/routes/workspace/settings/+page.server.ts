import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { WorkspaceService } from '$lib/server/workspace/service';
import type { PageServerLoad, Actions } from './$types';

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const rows = (await getDb().query('SELECT key,value FROM site_settings')).rows;
  const settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    input: {
      banner: settings.banner ?? { desktop: null, mobile: null, x: 50, y: 50, credit: '', source: '' },
      grantBanner: false,
      siteName: settings.identity?.siteName ?? '个人综合站',
      intro: settings.identity?.intro ?? '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。',
      featured: (settings['featured-content'] ?? []) as string[],
      projects: (settings['home-projects'] ?? []) as string[],
      giscus: {
        enabled: settings.giscus?.enabled === true,
        repo: settings.giscus?.repo ?? '',
        repoId: settings.giscus?.repoId ?? '',
        categoryId: settings.giscus?.categoryId ?? ''
      }
    },
    content: (
      await getDb().query<{ id: string; type: string; title: string }>(
        "SELECT c.id,c.type,p.title FROM content_items c JOIN public_content p ON p.version_id=c.public_version_id WHERE c.type IN ('article','note','project') ORDER BY p.title,c.id"
      )
    ).rows
  };
};

export const actions: Actions = {
  default: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    const input = {
      banner: {
        desktop: String(f.get('desktop') ?? '') || null,
        mobile: String(f.get('mobile') ?? '') || null,
        x: Number(f.get('x') ?? 50),
        y: Number(f.get('y') ?? 50),
        credit: String(f.get('credit') ?? ''),
        source: String(f.get('source') ?? '')
      },
      grantBanner: f.get('grantBanner') === 'yes',
      siteName: String(f.get('siteName') ?? ''),
      intro: String(f.get('intro') ?? ''),
      featured: f.getAll('featured').map(String).filter(Boolean),
      projects: f.getAll('project').map(String).filter(Boolean),
      giscus: {
        enabled: f.get('enabled') === 'yes',
        repo: String(f.get('repo') ?? '') || undefined,
        repoId: String(f.get('repoId') ?? '') || undefined,
        categoryId: String(f.get('categoryId') ?? '') || undefined
      }
    };
    try {
      await new WorkspaceService(getDb()).saveSettings(owner, input);
      return { success: '站点设置已保存' };
    } catch (e) {
      return fail(400, {
        error:
          e instanceof Error && e.message.includes('重新认证') ? e.message : '保存失败，请检查字段、重复选项和公开状态',
        input
      });
    }
  }
};
