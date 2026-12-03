import { describe, expect, it } from 'vitest';
import {
  readingSections,
  decorateClippingHtml,
  renderClippingReading
} from '../../src/lib/server/clippings/reading.js';
import { htmlToMarkdown } from '../../src/lib/server/clippings/extract.js';
import { safeReturnPath } from '../../src/lib/server/auth/csrf.js';
import type { ClippingVersion } from '../../src/lib/clippings/types.js';
const posts = [1, 8].map((number) => ({
  number,
  author: number === 1 ? 'author' : 'reader',
  name: number === 1 ? '作者' : '读者',
  url: `https://linux.do/t/topic/10/${number}`,
  html: '',
  createdAt: null,
  updatedAt: null
}));
const version = {
  id: 'version',
  clipping_id: 'clip',
  title: '测试',
  author: 'author',
  created_at: '2026-12-02',
  content_hash: 'hash',
  body_text: '',
  body_markdown:
    '## 主楼 · 上下文\n\n作者：作者 · [原楼层](https://linux.do/t/topic/10/1)\n\n主楼正文\n\n---\n\n## 第 8 楼\n\n作者：读者 · [原楼层](https://linux.do/t/topic/10/8)\n\n> 引用内容\n\n已保存的回复与 ![图片](https://img.example/a.png)',
  raw_snapshot: {
    format: 1,
    kind: 'discourse',
    title: '测试',
    author: 'author',
    url: 'https://linux.do/t/topic/10/8',
    fetchedAt: '2026-12-02',
    updatedAt: null,
    posts,
    totalPosts: 8,
    requestedPosts: [8],
    warnings: []
  },
  manifest: { images: [], warnings: [], posts: [1, 8], totalPosts: 8, mode: 'selected', sourceFetchedAt: '2026-12-02' }
} satisfies ClippingVersion;
describe('private frontend clipping reading', () => {
  it('separates the saved main post and replies without mixing authors or losing hosted images', async () => {
    const sections = readingSections(version);
    expect(sections.map((p) => p.number)).toEqual([1, 8]);
    expect(sections[0].markdown).toBe('主楼正文');
    expect(sections[1].author).toBe('reader');
    expect(sections[1].markdown).toContain('https://img.example/a.png');
    const rendered = await renderClippingReading(version, { id: 'clip', source_url: version.raw_snapshot.url }, []);
    expect(rendered[1].html).toContain('<blockquote>');
    expect(rendered[1].html).toContain('https://img.example/a.png');
    expect(rendered[0].html).not.toContain('读者');
  });
  it('previews long replies while keeping the complete rendered content available', async () => {
    const longText = '长回复内容。'.repeat(70);
    const longVersion = {
      ...version,
      body_markdown: version.body_markdown.replace('已保存的回复与 ![图片](https://img.example/a.png)', longText)
    };
    const rendered = await renderClippingReading(longVersion, { id: 'clip', source_url: version.raw_snapshot.url }, []);
    expect(rendered[1].collapsible).toBe(true);
    expect(rendered[1].preview.length).toBeLessThanOrEqual(181);
    expect(rendered[1].html).toContain(longText);
    expect(rendered[0].collapsible).toBe(false);
  });
  it('does not treat a copied floor heading inside a quote or fenced code as a saved reply', () => {
    const changed = {
      ...version,
      body_markdown: version.body_markdown.replace(
        '主楼正文',
        '主楼正文\n\n> ## 第 8 楼\n> 作者：读者\n\n```md\n## 第 8 楼\n作者：读者\n```'
      )
    };
    const sections = readingSections(changed);
    expect(sections).toHaveLength(2);
    expect(sections[0].markdown).toContain('```md');
  });
  it('retains the entire saved body when old post boundaries cannot be verified', async () => {
    const legacy = { ...version, body_markdown: '未分段的主楼与回复完整正文' };
    const rendered = await renderClippingReading(legacy, { id: 'clip', source_url: legacy.raw_snapshot.url }, []);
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
  it('preserves Discourse quote attribution as a markdown blockquote', () => {
    const markdown = htmlToMarkdown(
      '<aside class="quote"><div class="title">读者：</div><blockquote><p>引用中的正文</p></blockquote></aside><p>我的回复</p>'
    );
    expect(markdown).toMatch(/^> 读者：/);
    expect(markdown).toContain('引用中的正文');
    expect(markdown).toContain('我的回复');
  });
  it('returns to the frontend collection after login without permitting open redirects', () => {
    expect(safeReturnPath('/clippings/abc?version=123#post-8')).toBe('/clippings/abc?version=123#post-8');
    for (const url of ['//evil.example', '/clippings-evil', '/%2fexample.com', '/clippings/../articles'])
      expect(safeReturnPath(url)).toBe('/workspace');
  });
});
