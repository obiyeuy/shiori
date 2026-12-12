import { error, fail, redirect } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { ClippingService } from '$lib/server/clippings/service';
import { discourseTarget, selectedPosts } from '$lib/server/clippings/url';
import type { Actions, PageServerLoad } from './$types';
import type { CaptureMode } from '$lib/clippings/types';
import { markdownImport } from '$lib/server/clippings/markdown';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const params = event.url.searchParams;
  const filter = {
    q: params.get('q') ?? '',
    host: params.get('host') ?? '',
    tag: params.get('tag') ?? '',
    collection: params.get('collection') ?? '',
    status: params.get('status') ?? '',
    archived: params.get('archived') === 'yes',
    page: Number(params.get('page') || 1)
  };
  try {
    return { ...(await new ClippingService(getDb()).list(filter)), filter };
  } catch (cause) {
    if (cause instanceof ZodError) throw error(400, '筛选条件无效，请重新选择');
    throw cause;
  }
};
export const actions: Actions = {
  import: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData(),
      service = new ClippingService(getDb());
    let id: string;
    try {
      const file = form.get('file');
      if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.md') || file.size > 1024 * 1024)
        throw new Error('请选择不超过 1 MiB 的 Markdown 文件');
      const imported = await markdownImport(await file.text(), { url: String(form.get('url') ?? '') });
      const item = await service.add(owner, {
        url: imported.snapshot.url,
        mode: 'main',
        collection: imported.collection
      });
      id = item.id;
      await service.capture(owner, id, { snapshot: imported.snapshot });
      if (!item.duplicate)
        await service.edit(owner, id, {
          collection: imported.collection,
          tags: imported.tags,
          notes: '',
          archived: false
        });
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '导入失败' });
    }
    throw redirect(303, `/workspace/clippings/${id}`);
  },
  add: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData();
    const urls = String(form.get('urls') ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!urls.length || urls.length > 20) return fail(400, { error: '请填写 1 至 20 条网页链接，每行一条' });
    const service = new ClippingService(getDb());
    let created: { id: string; duplicate: boolean }[];
    try {
      const selection = selectedPosts(String(form.get('selection') ?? ''));
      const mode = String(form.get('mode') || 'auto');
      created = [];
      for (const url of urls) {
        const target = discourseTarget(url);
        created.push(
          await service.add(owner, {
            url,
            mode: mode === 'auto' ? (target?.post ? 'selected' : 'author') : (mode as CaptureMode),
            selection: selection.length ? selection : target?.post ? [target.post] : [],
            collection: String(form.get('collection') ?? '')
          })
        );
      }
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '添加收藏失败' });
    }
    if (created.length === 1)
      throw redirect(
        303,
        `/workspace/clippings/${created[0].id}${created[0].duplicate ? '?duplicate=1' : '?capture=1'}`
      );
    return {
      added: created.length,
      message: `已收录 ${created.length} 条链接，打开条目即可保存全文；已有收藏不会重复创建`
    };
  }
};
