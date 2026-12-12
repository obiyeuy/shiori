import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { WorkspaceService } from '$lib/server/workspace/service';
import { listPublicContentChoices } from '$lib/server/public-queries';
import type { PageServerLoad, Actions } from './$types';

const stringList = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const [rows, content] = await Promise.all([
    getDb()
      .query(
        "SELECT key,value FROM site_settings WHERE key IN ('identity','featured-content','home-projects','giscus')"
      )
      .then((result) => result.rows),
    listPublicContentChoices()
  ]);
  const settings = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  // Older settings may still reference database ids; keep only selections that exist in the content tree.
  const available = new Set(content.map((item) => item.id));
  return {
    input: {
      siteName: settings.identity?.siteName ?? '个人综合站',
      intro: settings.identity?.intro ?? '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。',
      featured: stringList(settings['featured-content']).filter((id) => available.has(id)),
      projects: stringList(settings['home-projects']).filter((id) => available.has(id)),
      giscus: {
        enabled: settings.giscus?.enabled === true,
        repo: settings.giscus?.repo ?? '',
        repoId: settings.giscus?.repoId ?? '',
        categoryId: settings.giscus?.categoryId ?? ''
      }
    },
    content: content
      .filter((item) => ['article', 'note', 'project'].includes(item.type))
      .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN') || a.id.localeCompare(b.id))
  };
};

export const actions: Actions = {
  default: async (event) => {
    const owner = requireOwner(event),
      f = await event.request.formData();
    const input = {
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
