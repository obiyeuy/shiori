import { describe, expect, it } from 'vitest';
import {
  markdownClippingSections,
  decorateClippingHtml,
  renderMarkdownClippingSections
} from '../../src/lib/server/clippings/reading.js';
import { safeReturnPath } from '../../src/lib/server/auth/csrf.js';

const sampleMarkdown =
  '## 主楼 · 上下文\n\n作者：作者 · [原楼层](https://linux.do/t/topic/10/1)\n\n主楼正文\n\n---\n\n## 第 8 楼\n\n作者：读者 · [原楼层](https://linux.do/t/topic/10/8)\n\n> 引用内容\n\n已保存的回复与 ![图片](https://img.example/a.png)';
const clippingMeta = { id: 'clip', author: '作者', source_url: 'https://linux.do/t/topic/10/8' };

describe('private frontend clipping reading', () => {
  it('separates the saved main post and replies without mixing authors or losing hosted images', async () => {
    const sections = markdownClippingSections(sampleMarkdown, clippingMeta);
    expect(sections.map((p) => p.number)).toEqual([1, 8]);
    expect(sections[0].markdown).toBe('主楼正文');
    expect(sections[1].author).toBe('读者');
    expect(sections[1].markdown).toContain('https://img.example/a.png');
    const rendered = await renderMarkdownClippingSections(sampleMarkdown, clippingMeta, []);
    expect(rendered[1].html).toContain('<blockquote>');
    expect(rendered[1].html).toContain('https://img.example/a.png');
    expect(rendered[0].html).not.toContain('读者');
  });

  it('previews long replies while keeping the complete rendered content available', async () => {
    const longText = '长回复内容。'.repeat(70);
    const longMarkdown = sampleMarkdown.replace('已保存的回复与 ![图片](https://img.example/a.png)', longText);
    const rendered = await renderMarkdownClippingSections(longMarkdown, clippingMeta, []);
    expect(rendered[1].collapsible).toBe(true);
    expect(rendered[1].preview.length).toBeLessThanOrEqual(181);
    expect(rendered[1].html).toContain(longText);
    expect(rendered[0].collapsible).toBe(false);
  });

  it('does not treat a copied floor heading inside a quote or fenced code as a saved reply', () => {
    const changed = sampleMarkdown.replace(
      '主楼正文',
      '主楼正文\n\n> ## 第 8 楼\n> 作者：读者\n\n```md\n## 第 8 楼\n作者：读者\n```'
    );
    const sections = markdownClippingSections(changed, clippingMeta);
    expect(sections).toHaveLength(2);
    expect(sections[0].markdown).toContain('```md');
  });

  it('retains the entire saved body when post boundaries are absent', async () => {
    const rendered = await renderMarkdownClippingSections('未分段的主楼与回复完整正文', clippingMeta, []);
    expect(rendered).toHaveLength(1);
    expect(rendered[0].html).toContain('未分段的主楼与回复完整正文');
  });

  it('resolves only saved target floors and keeps unavailable floors on the original site', () => {
    const html = decorateClippingHtml(
      '<p><a href="https://linux.do/t/name/20/8">相关帖子</a></p><p><a href="https://linux.do/t/topic/20/9">未保存楼层</a></p><a href="https://linux.do/t/topic/10/8">本帖回复</a>',
      { id: 'current', url: 'https://linux.do/t/topic/10', posts: [1, 8] },
      [{ id: 'other', canonical_url: 'https://linux.do/t/topic/20', posts: [1, 8] }]
    );
    expect(html).toContain('/clippings/other#post-8');
    expect(html).toContain('href="#post-8"');
    expect(html).toContain('已保存 · 站内副本');
    expect(html).toContain('href="https://linux.do/t/topic/20/9"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('reserves hosted image space so lazy loading does not move floor anchors', () => {
    const html = decorateClippingHtml(
      '<p><img src="https://img.example/a.png" alt="插图"></p>',
      { id: 'clip', url: 'https://example.com', posts: [1] },
      [],
      'post-1',
      { 'https://img.example/a.png': { width: 800, height: 1600 } }
    );
    expect(html).toContain('width="800"');
    expect(html).toContain('height="1600"');
  });

  it('returns to the frontend collection after login without permitting open redirects', () => {
    expect(safeReturnPath('/clippings/abc?version=123#post-8')).toBe('/clippings/abc?version=123#post-8');
    for (const url of ['//evil.example', '/clippings-evil', '/%2fexample.com', '/clippings/../articles'])
      expect(safeReturnPath(url)).toBe('/workspace');
  });

  it('executes forceReload even when a debounced getSnapshot is already in flight', async () => {
    const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
    const { resolve } = await import('node:path');
    const { ClippingFsStore } = await import('../../src/lib/server/clippings/fs-store.js');
    const base = resolve('.local/verification');
    await mkdir(base, { recursive: true });
    const root = await mkdtemp(resolve(base, 'clipping-force-reload-'));
    await mkdir(resolve(root, 'clippings/sample'), { recursive: true });
    await writeFile(resolve(root, 'clippings/sample/index.md'), '---\ntitle: "初始标题"\n---\n\n正文一\n');
    const store = new ClippingFsStore(root, { debounceMs: 60_000 });
    const first = await store.getSnapshot();
    expect(first.documents[0]?.clipping.title).toBe('初始标题');

    await writeFile(resolve(root, 'clippings/sample/index.md'), '---\ntitle: "更新标题"\n---\n\n正文二\n');
    // Start a debounced getSnapshot() and concurrently trigger forceReload()
    const [debounced, forced] = await Promise.all([store.getSnapshot(), store.forceReload()]);
    expect(debounced.documents[0]?.clipping.title).toBe('初始标题');
    expect(forced.documents[0]?.clipping.title).toBe('更新标题');
    const { rm } = await import('node:fs/promises');
    await rm(root, { recursive: true, force: true });
  });
});
