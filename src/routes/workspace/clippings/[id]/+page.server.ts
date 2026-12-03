import { error, fail, redirect } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { ClippingService } from '$lib/server/clippings/service';
import { selectedPosts } from '$lib/server/clippings/url';
import { extractWeb } from '$lib/server/clippings/extract';
import { renderMarkdown } from '$lib/server/markdown/render';
import { htmlDocument } from '$lib/server/clippings/extract';
import type { CaptureMode, SourceSnapshot } from '$lib/clippings/types';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  let result;
  try {
    result = await new ClippingService(getDb()).get(event.params.id, event.url.searchParams.get('version'));
  } catch {
    throw error(404, '收藏或版本不存在');
  }
  let html = result.version ? (await renderMarkdown(result.version.body_markdown, 'preview')).html : '';
  // Link an already archived source to its private reading copy without changing the immutable version.
  if (html) {
    const doc = htmlDocument(html);
    const known = (await getDb().query('SELECT id,canonical_url FROM clippings WHERE current_version_id IS NOT NULL'))
      .rows;
    const copies = new Map(known.map((r) => [r.canonical_url, r.id]));
    const { canonicalUrl } = await import('$lib/server/clippings/url');
    for (const link of doc.querySelectorAll('a[href]')) {
      try {
        const saved = copies.get(canonicalUrl(link.getAttribute('href')!));
        if (saved && saved !== event.params.id) {
          link.setAttribute('href', `/workspace/clippings/${saved}`);
          link.setAttribute('title', '阅读站内收藏副本');
        }
      } catch {
        /* Anchors and non-web URLs remain as rendered. */
      }
    }
    html = doc.body.innerHTML;
  }
  // Raw source snapshots can be large; only expose them through the authenticated download.
  const version = result.version
    ? {
        id: result.version.id,
        title: result.version.title,
        author: result.version.author,
        manifest: result.version.manifest,
        created_at: result.version.created_at
      }
    : null;
  return {
    clipping: result.clipping,
    version,
    history: result.history,
    related: result.related,
    html,
    autoCapture:
      event.url.searchParams.get('capture') === '1' &&
      !result.clipping.current_version_id &&
      result.clipping.status === 'pending',
    duplicate: event.url.searchParams.has('duplicate')
  };
};
export const actions: Actions = {
  capture: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData();
    try {
      const result = await new ClippingService(getDb()).capture(owner, event.params.id, {
        mode: String(form.get('mode') || 'author') as CaptureMode,
        selection: selectedPosts(String(form.get('selection') ?? '')),
        retryImages: form.get('imagesOnly') === 'yes'
      });
      return {
        message: result.unchanged
          ? '内容没有变化，已保留原版本'
          : result.partial
            ? '正文已保存，请核对未保存的内容'
            : '正文和图片已保存'
      };
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '保存失败' });
    }
  },
  organize: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData();
    try {
      await new ClippingService(getDb()).edit(owner, event.params.id, {
        collection: String(form.get('collection') ?? ''),
        tags: String(form.get('tags') ?? '')
          .split(/[,，]/)
          .map((x) => x.trim())
          .filter(Boolean),
        notes: String(form.get('notes') ?? ''),
        archived: form.get('archived') === 'yes'
      });
      return { message: '整理与笔记已保存' };
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '保存失败' });
    }
  },
  manual: async (event) => {
    const owner = requireOwner(event),
      form = await event.request.formData(),
      service = new ClippingService(getDb());
    try {
      const { clipping } = await service.get(event.params.id);
      const file = form.get('file');
      const body = String(form.get('body') ?? '');
      let snapshot: SourceSnapshot;
      const raw = String(form.get('rawSnapshot') ?? '').trim();
      if (raw) {
        if (Buffer.byteLength(raw) > 8 * 1024 * 1024) throw new Error('原始快照最大 8 MiB');
        snapshot = JSON.parse(raw);
      } else if (file instanceof File && file.size > 0) {
        if (file.size > 8 * 1024 * 1024 || !/\.(html?|md|json)$/i.test(file.name))
          throw new Error('请选择不超过 8 MiB 的 HTML、Markdown 或论坛 JSON 文件');
        const text = await file.text();
        if (/\.json$/i.test(file.name)) {
          const data = JSON.parse(text);
          if (
            data.format !== 1 ||
            !Array.isArray(data.posts) ||
            !data.posts.length ||
            data.posts.some(
              (p: { html?: unknown; url?: unknown }) => typeof p.html !== 'string' || typeof p.url !== 'string'
            )
          )
            throw new Error('JSON 必须是本站导出的原始快照格式');
          snapshot = {
            ...data,
            url: clipping.source_url,
            fetchedAt: data.fetchedAt || new Date().toISOString()
          };
        } else if (/\.html?$/i.test(file.name)) snapshot = extractWeb(text, clipping.source_url, true);
        else snapshot = await markdownSnapshot(String(form.get('title') || clipping.title), text, clipping.source_url);
      } else snapshot = await markdownSnapshot(String(form.get('title') || clipping.title), body, clipping.source_url);
      await service.capture(owner, event.params.id, { snapshot });
      return { message: '手动内容已保存为新版本，图片已尝试转存图床' };
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '手动导入失败' });
    }
  },
  resource: async (event) => {
    const owner = requireOwner(event);
    let id: string;
    try {
      id = await new ClippingService(getDb()).makeResourceDraft(owner, event.params.id);
    } catch (e) {
      return fail(400, { error: e instanceof Error ? e.message : '生成草稿失败' });
    }
    throw redirect(303, `/workspace/content/${id}/edit`);
  }
};
async function markdownSnapshot(title: string, body: string, url: string): Promise<SourceSnapshot> {
  if (!body.trim()) throw new Error('请粘贴正文或选择文件');
  const html = (await renderMarkdown(body, 'preview')).html;
  return {
    format: 1,
    kind: 'manual',
    title: title.slice(0, 300),
    author: '',
    url,
    fetchedAt: new Date().toISOString(),
    updatedAt: null,
    totalPosts: null,
    requestedPosts: [],
    warnings: ['手动补录内容，请核对是否包含所需的全部正文'],
    posts: [{ number: 1, author: '', name: '', createdAt: null, updatedAt: null, html, url }]
  };
}
