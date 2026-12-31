import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdir, mkdtemp, writeFile, symlink, rename, utimes } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import sharp from 'sharp';
import { parseFrontmatter, splitFrontmatter } from '../../src/lib/server/content/frontmatter.js';
import { ContentStore, getContentStore } from '../../src/lib/server/content/store.js';
import { assetRelativePath } from '../../src/lib/server/content/assets.js';
import { renderMarkdown } from '../../src/lib/server/markdown/render.js';
import {
  getHomeData,
  getPublicDetail,
  getPublicListing,
  publicCollection,
  publicDetailNavigation,
  publicTags,
  publicSeries,
  getPublicUpdates,
  listPublicContentChoices
} from '../../src/lib/server/public-queries.js';
import { searchPublic } from '../../src/lib/server/search/query.js';
import { rssDocument, sitemapDocument } from '../../src/lib/server/public-feed.js';
import { markdownClippingSections } from '../../src/lib/server/clippings/reading.js';
import { ClippingFsStore } from '../../src/lib/server/clippings/fs-store.js';
import {
  GET as contentGet,
  HEAD as contentHead
} from '../../src/routes/content-assets/[type]/[slug]/[...file]/+server.js';
import { GET as clippingGet } from '../../src/routes/clippings-assets/[slug]/[...file]/+server.js';
import type { RequestHandler } from '@sveltejs/kit';

async function fixture() {
  const base = resolve('.local/verification');
  await mkdir(base, { recursive: true });
  return mkdtemp(resolve(base, 'content-storage-'));
}
async function put(root: string, path: string, body: string | Buffer) {
  await mkdir(dirname(resolve(root, path)), { recursive: true });
  await writeFile(resolve(root, path), body);
}
async function image(root: string, path: string) {
  await put(
    root,
    path,
    await sharp({ create: { width: 24, height: 16, channels: 3, background: '#fff' } })
      .png()
      .toBuffer()
  );
}
const event = (params: Record<string, string>, owner = false, method = 'GET', headers: Record<string, string> = {}) =>
  ({
    params,
    locals: { owner: owner ? { userId: 'owner' } : null },
    request: new Request('https://site.test/image', { method, headers })
  }) as unknown as Parameters<RequestHandler>[0];
afterEach(() => vi.unstubAllEnvs());

describe('safe frontmatter and Markdown rendering', () => {
  it('supports scalar and array YAML without interpreting dates as objects', () => {
    const result = parseFrontmatter(
      '---\ntitle: "引号：标题"\ndate: 2024-02-29\ndraft: false\norder: 2.5\ntags: [中文, "a,b", \'it\'\'s\']\nrelated:\n  - note/next\n  - "article/test"\n---\n# 正文',
      'article'
    );
    expect(result.attributes).toMatchObject({
      title: '引号：标题',
      date: '2024-02-29',
      order: 2.5,
      draft: false,
      comments: true,
      tags: ['中文', 'a,b', "it's"],
      related: ['note/next', 'article/test']
    });
    expect(result.body).toBe('# 正文');
    expect(parseFrontmatter('plain text', 'moment').attributes.comments).toBe(false);
  });
  it.each([
    'title: !!js/function >\n  x',
    'title: &anchor hello',
    'title: *anchor',
    'title: {a: b}',
    'title: [nested, [array]]',
    'title: x\ntitle: y',
    '__proto__: polluted',
    'draft: yes',
    'date: 2025-02-30',
    'unknown: value',
    'demoUrl: javascript:alert(1)',
    'codeUrl: data:text/html,evil',
    'toolUrl: /clippings/private',
    'sourceUrl: https://user@example.test'
  ])('rejects unsafe or invalid YAML: %s', (yaml) => {
    expect(() => parseFrontmatter(`---\n${yaml}\n---\nbody`, 'article')).toThrow();
  });
  it('supports unindented YAML sequences and finite scientific numbers', () => {
    const parsed = parseFrontmatter('---\ntags:\n- 中文\n- example\norder: 1e2\n---\n# 标题', 'note');
    expect(parsed.attributes.tags).toEqual(['中文', 'example']);
    expect(parsed.attributes.order).toBe(100);
    expect(() => parseFrontmatter('---\norder: 1e999\n---\n正文', 'note')).toThrow();
  });
  it('limits document size and rejects unterminated YAML', () => {
    expect(() => splitFrontmatter('x'.repeat(1024 * 1024 + 1))).toThrow(/1 MiB/);
    expect(() => splitFrontmatter('---\ntitle: x')).toThrow(/结束/);
  });
  it('extracts and strips only the first top-level H1, applies local dimensions and rejects legacy protocols', async () => {
    const rendered = await renderMarkdown(
      '# **标题**\n\n## 小节\n\n# 第二个\n\n![图](./assets/a.png)\n\n![装饰](cover.png "decorative")\n\n![旧图](media:01234567-89ab-4def-8123-456789abcdef)',
      {
        stripFirstH1: true,
        resolveImage: (raw) =>
          raw.startsWith('media:') ? null : { src: '/content-assets/articles/demo/assets/a.png', width: 24, height: 16 }
      }
    );
    expect(rendered.extractedTitle).toBe('标题');
    expect(rendered.toc.map((item) => item.text)).toEqual(['小节', '第二个']);
    expect(rendered.html).toContain('width="24" height="16"');
    expect(rendered.html).toContain('alt=""');
    expect(rendered.media).toEqual([]);
    expect(rendered.unresolved).toEqual(['media:01234567-89ab-4def-8123-456789abcdef']);
    expect(rendered.html).not.toContain('/media/');
  });
  it('retains HTTPS policy, HTML escaping, sanitizer, math, highlighting, diagrams and tables', async () => {
    const r = await renderMarkdown(
      '<script>alert(1)</script>\n\n![外图](https://images.test/x.png)\n\n[x](javascript:alert(1))\n\n$x^2$\n\n```js\nlet x=1;\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n|a|b|\n|-|-|\n|1|2|'
    );
    expect(r.html).not.toMatch(/<script|href="javascript/);
    for (const item of [
      'loading="lazy"',
      'decoding="async"',
      'referrerpolicy="no-referrer"',
      'katex',
      'shiki',
      'mermaid-block',
      'table-scroll'
    ])
      expect(r.html.toLowerCase()).toContain(item.toLowerCase());
    expect(
      (await renderMarkdown('![图](https://images.test/x.png)', { allowExternalHttpsImages: false })).unresolved
    ).toEqual(['https://images.test/x.png']);
    expect(
      (await renderMarkdown('![图](javascript:x)', { resolveImage: () => ({ src: 'javascript:x' }) })).html
    ).not.toContain('<img');
  });
});

describe('file content snapshots and queries', () => {
  it('infers title/date/summary/cover, isolates drafts, prefers bundles and freezes snapshots', async () => {
    const root = await fixture();
    await put(root, 'articles/2024-03-02-test.md', '# 文件版本\n\n旧');
    await put(root, 'articles/2024-03-02-test/index.md', '# Bundle 标题\n\n正文 **内容**\n\n![图](./assets/a.png)');
    await image(root, 'articles/2024-03-02-test/assets/a.png');
    await image(root, 'articles/2024-03-02-test/cover.png');
    await put(root, 'articles/draft.md', '---\ndraft: true\n---\n# 机密草稿');
    await put(root, 'articles/bad.md', '---\ndraft: not-a-boolean\n---\n# 坏文件');
    await put(root, 'articles/_ignored.md', '# 不加载');
    await put(root, 'articles/.hidden/index.md', '# 不加载');
    await put(root, 'articles/Upper.md', '# 无效 slug');
    await put(root, 'clippings/private.md', '# 私人收藏');
    await put(root, 'moments/simple.md', '纯文本动态');
    const store = new ContentStore(root, { debounceMs: 0 });
    const snapshot = await store.getSnapshot();
    expect(snapshot.documents).toHaveLength(2);
    expect(snapshot.drafts).toBe(1);
    const doc = snapshot.documents.find((doc) => doc.row.type === 'article')!;
    expect(doc.row.title).toBe('Bundle 标题');
    expect(doc.row.first_published_at).toBe('2024-03-02T00:00:00.000Z');
    expect(doc.row.summary).toContain('正文 内容');
    expect(doc.row.rendered_html).not.toContain('<h1');
    expect(doc.row.rendered_html).toContain('/content-assets/articles/2024-03-02-test/assets/a.png');
    expect(doc.row.payload).toMatchObject({
      coverUrl: expect.stringMatching(/^\/content-assets\/articles\/2024-03-02-test\/cover\.png\?v=[a-f0-9]{24}$/),
      coverWidth: 24,
      coverHeight: 16
    });
    expect(snapshot.warnings.map((warning) => warning.message).join(' ')).toMatch(/冲突/);
    expect(snapshot.warnings.length).toBe(3);
    expect(Object.isFrozen(doc.row.payload)).toBe(true);
    expect(snapshot.documents.some((doc) => doc.key.includes('draft') || doc.key.includes('private'))).toBe(false);
    expect(await getPublicDetail('article', 'draft', store)).toBeNull();
  });
  it('uses mtime when no date prefix exists and detects cover under assets', async () => {
    const root = await fixture();
    await put(root, 'notes/mtime/index.md', '# 标题\n\n正文');
    await image(root, 'notes/mtime/assets/cover.webp');
    await utimes(resolve(root, 'notes/mtime/index.md'), new Date('2022-05-04'), new Date('2022-05-04'));
    const doc = (await new ContentStore(root).getSnapshot()).documents[0];
    expect(doc.row.first_published_at).toBe('2022-05-04T00:00:00.000Z');
    expect(doc.row.payload.coverUrl).toContain('/assets/cover.webp');
  });
  it('provides aliases, named groups, navigation and settings choices with legacy ids', async () => {
    const root = await fixture();
    await put(
      root,
      'articles/first.md',
      '---\nid: legacy-id\nfeatured: true\nrssId: urn:old:first\ndate: 2024-01-01\nupdated: 2025-01-01\ntags: [中文标签]\nseries: 入门系列\norder: 2\ncollection: [合集/测试]\naliases: [old-first]\nrelated: [note/other]\n---\n# 第一篇\n\n正文'
    );
    await put(
      root,
      'articles/second.md',
      '---\ndate: 2024-02-01\ntags: [中文标签]\nseries: 入门系列\norder: 1\n---\n# 第二篇'
    );
    await put(root, 'notes/other.md', '---\ndate: 2023-01-01\n---\n# 推荐');
    await put(root, 'projects/work.md', '---\nfeatured: true\n---\n# 作品');
    const store = new ContentStore(root);
    const snapshot = await store.getSnapshot();
    expect(snapshot.series[0].keys).toEqual(['article/second', 'article/first']);
    expect(await getPublicDetail('article', 'old-first', store)).toEqual({ redirect: '/articles/first' });
    expect((await getPublicListing('article', 1, ['中文标签'], store)).total).toBe(2);
    expect((await publicCollection('series', '入门系列', 1, store))?.items.map((item) => item.slug)).toEqual([
      'second',
      'first'
    ]);
    expect(await publicTags(store)).toEqual([{ id: '中文标签', name: '中文标签', count: 2 }]);
    expect((await publicSeries('collection', store))[0].name).toBe('合集/测试');
    const navigation = await publicDetailNavigation('legacy-id', 'article', '入门系列', store);
    expect(navigation.series?.previous?.slug).toBe('second');
    expect(navigation.related[0].slug).toBe('other');
    expect((await getPublicUpdates(1, store)).items[0].slug).toBe('first');
    const home = await getHomeData(store);
    expect(home.featured[0].slug).toBe('first');
    expect(home.projects[0].slug).toBe('work');
    expect((await listPublicContentChoices(store)).some((item) => item.id === 'article/first')).toBe(true);
    expect(await rssDocument('https://site.test', store)).toContain('urn:old:first');
    const sitemap = await sitemapDocument('https://site.test', store);
    expect(sitemap).toContain('/tags/%E4%B8%AD%E6%96%87%E6%A0%87%E7%AD%BE');
    expect(sitemap).toContain('/collections/%E5%90%88%E9%9B%86%2F%E6%B5%8B%E8%AF%95');
  });
  it('immediately observes atomic slot switches and coalesces concurrent reloads', async () => {
    const root = await fixture();
    await put(root, 'slot-a/articles/one.md', '# A');
    await put(root, 'slot-b/articles/two.md', '# B');
    await symlink('slot-a', resolve(root, 'current'));
    const store = new ContentStore(resolve(root, 'current'), { debounceMs: 60000 });
    const first = await store.getSnapshot();
    expect(first.documents[0].row.title).toBe('A');
    await symlink('slot-b', resolve(root, 'pending'));
    await rename(resolve(root, 'pending'), resolve(root, 'current'));
    const pending = store.getSnapshot();
    expect(store.getSnapshot()).toBe(pending);
    const second = await pending;
    expect(second.documents[0].row.title).toBe('B');
    expect(second.revisionKey).not.toBe(first.revisionKey);
    await rename(resolve(root, 'slot-b'), resolve(root, 'slot-b-retained'));
    const retained = await store.getSnapshot();
    expect(retained.documents[0].row.title).toBe('B');
    expect(retained.warnings).not.toHaveLength(0);
  });
  it('accepts deliberately removed type directories on a validated slot switch', async () => {
    const root = await fixture();
    await put(root, 'slot-a/articles/removed.md', '# 旧文章');
    await put(root, 'slot-a/notes/kept.md', '# 笔记');
    await put(root, 'slot-a/clippings/removed.md', '# 旧收藏');
    await put(root, 'slot-b/notes/kept.md', '# 新笔记');
    await symlink('slot-a', resolve(root, 'current'));
    const store = new ContentStore(resolve(root, 'current'));
    const clippings = new ClippingFsStore(resolve(root, 'current'));
    expect((await store.getSnapshot()).documents).toHaveLength(2);
    expect((await clippings.getSnapshot()).documents).toHaveLength(1);
    await symlink('slot-b', resolve(root, 'pending'));
    await rename(resolve(root, 'pending'), resolve(root, 'current'));
    expect((await store.getSnapshot()).documents.map((doc) => doc.row.title)).toEqual(['新笔记']);
    expect((await clippings.getSnapshot()).documents).toHaveLength(0);
  });
  it('notices file edits at the same length and skips individual malformed documents', async () => {
    const root = await fixture();
    await put(root, 'notes/ok.md', '# A');
    const store = new ContentStore(root, { debounceMs: 0 });
    const first = await store.getSnapshot();
    await put(root, 'notes/ok.md', '# B');
    await put(root, 'notes/bad.md', '---\ndraft: !bad\n---');
    const second = await store.getSnapshot();
    expect(second.documents[0].row.title).toBe('B');
    expect(second.warnings).toHaveLength(1);
    expect(second.revisionKey).not.toBe(first.revisionKey);
  });
});

describe('memory search ranking and snippets', () => {
  it('ranks title over tags, summary, details and body; matches all words and safely highlights NFKC text', async () => {
    const root = await fixture();
    await put(root, 'articles/title.md', '---\nsummary: 说明\n---\n# ＡＬＰＨＡ\n\nBeta <script>unsafe</script> alpha');
    await put(root, 'articles/tag.md', '---\ntags: [alpha]\n---\n# 标签\n\nBeta');
    await put(root, 'articles/summary.md', '---\nsummary: alpha beta\n---\n# 摘要');
    await put(root, 'articles/details.md', '---\nsummary: 普通说明\ndescription: alpha beta\n---\n# 详情');
    await put(root, 'articles/body.md', '---\nsummary: 普通说明\n---\n# 正文\n\nalpha beta');
    await put(root, 'articles/missing.md', '# 无关\n\nalpha');
    const store = new ContentStore(root);
    const result = await searchPublic({ q: 'ALPHA beta' }, store);
    expect(result.items.map((item) => item.slug)).toEqual(['title', 'tag', 'summary', 'details', 'body']);
    expect(result.items[0].snippet).toContain('Beta');
    expect(result.items[0].snippet).not.toContain('<mark>');
    expect(result.items[0].snippet).not.toContain('<script>');
    expect((await searchPublic({ q: 'alpha', tag: ['alpha'] }, store)).items.map((item) => item.slug)).toEqual(['tag']);
    expect((await searchPublic({ q: '' }, store)).total).toBe(0);
    await expect(searchPublic({ q: 'alpha', page: -1 }, store)).rejects.toThrow(/页码/);
  });
});

describe('bitmap routes', () => {
  it('serves GET/HEAD with dimensions, cache and ETag; draft assets stay 404', async () => {
    const root = await fixture();
    vi.stubEnv('CONTENT_ROOT', root);
    await put(root, 'articles/live/index.md', '# Live');
    await image(root, 'articles/live/assets/pic.png');
    await put(root, 'articles/draft/index.md', '---\ndraft: true\n---\n# Draft');
    await image(root, 'articles/draft/assets/pic.png');
    const params = { type: 'articles', slug: 'live', file: 'assets/pic.png' };
    const response = await contentGet(event(params));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toContain('stale-while-revalidate=86400');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(
      (await contentGet(event(params, false, 'GET', { 'if-none-match': `W/${response.headers.get('etag')}` }))).status
    ).toBe(304);
    const head = await contentHead(event(params, false, 'HEAD'));
    expect(await head.text()).toBe('');
    expect(head.headers.get('content-length')).toBe(response.headers.get('content-length'));
    expect((await contentGet(event({ ...params, slug: 'draft' }))).status).toBe(404);
    expect((await contentGet(event({ ...params, type: 'clippings' }))).status).toBe(404);
    expect(getContentStore(root)).toBe(getContentStore(root));
  });
  it('rejects traversal, hidden files, backslashes, encoded paths, SVG and symlink escapes', async () => {
    const root = await fixture();
    vi.stubEnv('CONTENT_ROOT', root);
    await put(root, 'articles/live/index.md', '# Live');
    await image(root, 'outside.png');
    await symlink(resolve(root, 'outside.png'), resolve(root, 'articles/live/escape.png'));
    await put(root, 'articles/live/evil.svg', '<svg/>');
    await put(root, 'articles/live/disguised.png', '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"/>');
    for (const file of [
      '../outside.png',
      '%2e%2e/outside.png',
      '%252e%252e/outside.png',
      'assets\\x.png',
      '\0.png',
      '.hidden.png',
      'assets/_hidden.png',
      'evil.svg',
      'disguised.png',
      'escape.png',
      '/outside.png'
    ]) {
      expect((await contentGet(event({ type: 'articles', slug: 'live', file }))).status, file).toBe(404);
    }
    for (const path of ['a.svg', 'assets/../a.png', '//evil.test/a.png']) expect(assetRelativePath(path)).toBeNull();
  });
  it('requires an owner in the private handler and forbids public caching', async () => {
    const root = await fixture();
    vi.stubEnv('CONTENT_ROOT', root);
    await put(root, 'clippings/private/index.md', '# 私人');
    await image(root, 'clippings/private/assets/x.png');
    const params = { slug: 'private', file: 'assets/x.png' };
    expect((await clippingGet(event(params))).status).toBe(401);
    const response = await clippingGet(event(params, true));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('referrer-policy')).toBe('same-origin');
    expect((await clippingGet(event({ ...params, file: '../secret.png' }, true))).status).toBe(404);
    expect((await new ContentStore(root).getSnapshot()).documents).toHaveLength(0);
  });
});

describe('private file clippings', () => {
  it('preserves body lines directly following post metadata', () => {
    const sections = markdownClippingSections(
      '## 主楼\n\n作者：alice\n第一行正文\n第二行正文\n\n## 第 2 楼\n\n作者：bob\n回复正文',
      { author: '', source_url: '' }
    );
    expect(sections).toHaveLength(2);
    expect(sections[0].markdown).toBe('第一行正文\n第二行正文');
    expect(sections[1].markdown).toBe('回复正文');
  });
  it('splits Markdown posts, rewrites saved links, keeps external cards and folds long replies', async () => {
    const root = await fixture();
    await put(
      root,
      'clippings/topic/index.md',
      `---\nsourceUrl: https://linux.do/t/topic/123\nauthor: alice\ncollection: 阅读\ntags: [后端]\n---\n# 话题\n\n## 主楼\n\n作者：alice · [原文](https://linux.do/t/topic/123)\n\n[回复](https://linux.do/t/topic/123/2)\n\n[已保存](https://example.test/other)\n\n[外链](https://external.test/page)\n\n![图](assets/a.png)\n\n---\n\n## 第 2 楼\n\n作者：bob · [原文](https://linux.do/t/topic/123/2)\n\n${'长回复'.repeat(100)}`
    );
    await image(root, 'clippings/topic/assets/a.png');
    await put(
      root,
      'clippings/other.md',
      '---\nsourceUrl: https://example.test/other\ncollection: 阅读\n---\n# 其他副本'
    );
    await put(root, 'clippings/archived.md', '---\narchived: true\n---\n# 归档');
    const store = new ClippingFsStore(root, { debounceMs: 0 });
    const page = await store.list({ host: 'linux.do', tag: '后端', q: '话题' });
    expect(page.total).toBe(1);
    expect(page.facets.count).toBe(2);
    expect((await store.list({ archived: true })).total).toBe(1);
    const detail = (await store.get('topic'))!;
    expect(detail.sections.map((section) => section.number)).toEqual([1, 2]);
    expect(detail.sections[1].author).toBe('bob');
    expect(detail.sections[1].collapsible).toBe(true);
    expect(detail.sections[0].html).toContain('href="#post-2"');
    expect(detail.sections[0].html).toContain('href="/clippings/other"');
    expect(detail.sections[0].html).toContain('data-clipping-link="saved"');
    expect(detail.sections[0].html).toContain('saved-link-card');
    expect(detail.sections[0].html).toContain('width="24"');
    expect(detail.sections[0].html).toContain('/clippings-assets/topic/assets/a.png');
    expect(detail.related[0].slug).toBe('other');
    expect(await store.get('missing')).toBeNull();
    expect((await store.get('other'))?.sections).toHaveLength(1);
  });
});

describe('review regression guards', () => {
  it('preserves mid-body H1 and leading chapter H1 when frontmatter title differs', async () => {
    const root = await fixture();
    await put(root, 'articles/chapter.md', '---\ntitle: 文章总标题\n---\n# 第一章\n\n正文内容');
    await put(root, 'articles/mid-h1.md', '---\ntitle: 引言文章\n---\n先有一段引言。\n\n# 中段章节\n\n继续写');
    const store = new ContentStore(root, { debounceMs: 0 });
    const chapter = (await store.getSnapshot()).documents.find((d) => d.row.slug === 'chapter')!;
    const mid = (await store.getSnapshot()).documents.find((d) => d.row.slug === 'mid-h1')!;
    expect(chapter.row.title).toBe('文章总标题');
    expect(chapter.row.rendered_html).toContain('第一章');
    expect(mid.row.rendered_html).toContain('中段章节');
  });

  it('prevents non-bundle public posts from serving unreferenced draft images in shared assets/', async () => {
    const root = await fixture();
    vi.stubEnv('CONTENT_ROOT', root);
    await put(root, 'articles/public-flat.md', '# 公开\n\n![可见](assets/public.png)');
    await put(root, 'articles/draft-flat.md', '---\ndraft: true\n---\n# 草稿\n\n![秘密](assets/secret.png)');
    await image(root, 'articles/assets/public.png');
    await image(root, 'articles/assets/secret.png');
    expect((await contentGet(event({ type: 'articles', slug: 'public-flat', file: 'assets/public.png' }))).status).toBe(
      200
    );
    expect((await contentGet(event({ type: 'articles', slug: 'public-flat', file: 'assets/secret.png' }))).status).toBe(
      404
    );
  });

  it('executes ContentStore.forceReload even when a debounced getSnapshot is already in flight', async () => {
    const root = await fixture();
    await put(root, 'articles/live.md', '# 初始版本\n\n正文');
    const store = new ContentStore(root, { debounceMs: 60_000 });
    expect((await store.getSnapshot()).documents[0].row.title).toBe('初始版本');

    await put(root, 'articles/live.md', '# 强制刷新版本\n\n正文');
    const [, forced] = await Promise.all([store.getSnapshot(), store.forceReload()]);
    expect(forced.documents[0].row.title).toBe('强制刷新版本');
  });

  it('prevents a stale background revalidation from overwriting a newer forceReload snapshot', async () => {
    const root = await fixture();
    await put(root, 'articles/live.md', '# 第一版\n\n正文');
    const store = new ContentStore(root, { debounceMs: 1 });
    expect((await store.getSnapshot()).documents[0].row.title).toBe('第一版');

    await new Promise((r) => setTimeout(r, 15));
    await put(root, 'articles/live.md', '# 中间版\n\n正文');
    // Triggers background revalidation while returning the stale snapshot immediately.
    await store.getSnapshot();
    await put(root, 'articles/live.md', '# 最终版\n\n正文');
    const forced = await store.forceReload();
    expect(forced.documents[0].row.title).toBe('最终版');
    // Wait briefly so any background work has settled, then confirm snapshot was not rolled back.
    await new Promise((r) => setTimeout(r, 50));
    expect((await store.getSnapshot()).documents[0].row.title).toBe('最终版');
  });

  it('publishes scheduled content automatically once its publish timestamp passes without file edits', async () => {
    const root = await fixture();
    const publishAt = new Date(Date.now() + 60_000).toISOString();
    await put(root, 'articles/scheduled.md', `---\ndate: "${publishAt}"\n---\n# 定时文章\n\n正文`);
    const baseNow = Date.now();
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseNow);
    try {
      const store = new ContentStore(root, { debounceMs: 0 });
      const before = await store.getSnapshot();
      expect(before.documents).toHaveLength(0);
      expect(before.drafts).toBe(1);

      nowSpy.mockReturnValue(baseNow + 120_000);
      const after = await store.getSnapshot();
      expect(after.documents).toHaveLength(1);
      expect(after.documents[0].row.title).toBe('定时文章');
      expect(after.drafts).toBe(0);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('strips XML 1.0 illegal control characters in RSS and sitemap, normalizes origin and deduplicates URLs', async () => {
    const { DOMParser } = await import('@xmldom/xmldom');
    const root = await fixture();
    await put(
      root,
      'articles/ctrl.md',
      '---\ntitle: "标题\\u0000\\u000b\\u001b正常"\nsummary: "摘\\u0001要"\nrssId: "urn:test:\\u0002id"\ntags: ["标\\u0008签"]\n---\n# 正文'
    );
    await put(root, 'tools/metadata-editor.md', '---\ntitle: 元数据工具\n---\n正文');
    const store = new ContentStore(root, { debounceMs: 0 });
    const rss = await rssDocument('https://site.test/', store);
    const sitemap = await sitemapDocument('https://site.test/', store);
    expect(rss).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
    expect(rss).toContain('<link>https://site.test/articles/ctrl</link>');
    expect(sitemap).not.toContain('https://site.test//');
    expect(sitemap.match(/<loc>https:\/\/site\.test\/tools\/metadata-editor<\/loc>/g)).toHaveLength(1);
    const strictParse = (xml: string) =>
      new DOMParser({
        onError: (level, message) => {
          throw new Error(`${level}: ${message}`);
        }
      }).parseFromString(xml, 'application/xml');
    expect(() => strictParse(rss)).not.toThrow();
    expect(() => strictParse(sitemap)).not.toThrow();
  });

  it('marks early content-assets 404 responses as private, no-store with nosniff', async () => {
    const root = await fixture();
    vi.stubEnv('CONTENT_ROOT', root);
    for (const params of [
      { type: 'invalid', slug: 'live', file: 'a.png' },
      { type: 'articles', slug: 'missing-doc', file: 'a.png' }
    ]) {
      const response = await contentGet(event(params));
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    }
  });
});
