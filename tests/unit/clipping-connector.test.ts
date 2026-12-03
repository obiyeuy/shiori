import { describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { runInNewContext, Script } from 'node:vm';
import { personalSiteUserscript } from '../../src/lib/server/clippings/userscript.js';
import { markdownImport } from '../../src/lib/server/clippings/markdown.js';
import { prepareSnapshot } from '../../src/lib/server/clippings/images.js';
import type { SourceSnapshot, ClippingImage } from '../../src/lib/clippings/types.js';

describe('browser collector distribution', () => {
  it('ships an installable, attributed integration without upstream update overwrites or credentials', () => {
    const script = personalSiteUserscript('http://localhost:5181');
    new Script(script);
    expect(script).toContain('// @name         Discourse Saver · 个人站收藏版');
    expect(script).toContain("GM_registerMenuCommand('仅保存到个人站'");
    expect(script).toContain("GM_registerMenuCommand('导出 Markdown'");
    expect(script).toContain('阿成');
    expect(script).not.toMatch(/^\/\/ @(downloadURL|updateURL)/m);
    expect(script).not.toContain('__PERSONAL_SITE_ORIGIN__');
    expect(script).not.toContain("console.log('[Discourse Saver] 配置:', config)");
  });
  it('validates mixed floor selections and preserves forum page location while collecting', async () => {
    const source = await readFile('src/lib/assets/userscripts/personal-site-extension.txt', 'utf8');
    const posts = [1, 8, 9].map((n) => ({
      id: n,
      post_number: n,
      username: n === 1 ? 'author' : 'reply',
      cooked: `<p>第${n}楼</p>`
    }));
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ title: '标题', posts_count: 9, post_stream: { posts, stream: [1, 8, 9] } })
    }));
    const module = runInNewContext(
      source.replace('__PERSONAL_SITE_ORIGIN__', '"http://localhost:5181"') + '; PersonalSiteModule',
      {
        URL,
        Map,
        Set,
        Date,
        JSON,
        Number,
        Array,
        console,
        location: { origin: 'https://linux.do', pathname: '/t/topic/3091331/8' },
        GM_getValue: (_key: string, fallback: unknown) => fallback,
        UtilModule: { showNotification: vi.fn() },
        fetch,
        DOMParser: class {
          parseFromString(html: string) {
            return { body: { innerHTML: html }, querySelectorAll: () => [] };
          }
        }
      }
    );
    expect([...module.parseFloors('1,3,5-7，8')]).toEqual([1, 3, 5, 6, 7, 8]);
    expect(() => module.parseFloors('8-2')).toThrow();
    expect(() => module.parseFloors('0')).toThrow();
    expect(module.validateSite('http://100.127.175.51:5180')).toBe('http://100.127.175.51:5180');
    expect(() => module.validateSite('http://example.com')).toThrow();
    const result = await module.collect([8]);
    expect(result.posts.map((post: { number: number }) => post.number)).toEqual([1, 8]);
    expect(result.url).toBe('https://linux.do/t/topic/3091331/8');
    expect(fetch.mock.calls).toHaveLength(1);
  });
});
describe('Discourse Saver Markdown interchange', () => {
  it('reads supplied Chinese frontmatter and keeps the original markdown source', async () => {
    const body =
      '| 项目 | 说明 |\n| --- | --- |\n| A | B |\n\n```ts\nconst value = 1;\n```\n\n![示意](https://cdn.example/a.png)';
    const imported = await markdownImport(
      '---\n来源: https://linux.do/t/topic/12\n标题: "值得收藏的文章"\n作者: author\n分类: 资料\ntags:\n  - 支付\n  - "教程"\n---\n\n' +
        body
    );
    expect(imported.snapshot.title).toBe('值得收藏的文章');
    expect(imported.tags).toEqual(['支付', '教程']);
    expect(imported.collection).toBe('资料');
    expect(imported.snapshot.posts[0].markdown).toBe(body);
  });
  it('preserves code, tables and nested image links while using uploaded image-host copies', async () => {
    const markdown =
      '| 项目 | 说明 |\n| --- | --- |\n| A | B |\n\n```js\nconst x = 1;\n```\n\n[![示意](https://cdn.example/a.png)](https://cdn.example/a.png)\n\n![另一张][img]\n\n[img]: https://cdn.example/a.png';
    const snapshot: SourceSnapshot = {
      format: 1,
      kind: 'manual',
      title: '测试',
      author: 'author',
      url: 'https://example.com/a',
      fetchedAt: new Date().toISOString(),
      updatedAt: null,
      totalPosts: null,
      requestedPosts: [],
      warnings: [],
      posts: [
        {
          number: 1,
          author: 'author',
          name: '作者',
          html: '',
          markdown,
          url: 'https://example.com/a',
          createdAt: null,
          updatedAt: null
        }
      ]
    };
    const read = vi.fn(),
      upload = vi.fn();
    const imported: ClippingImage = {
      source: 'https://cdn.example/a.png',
      alt: '示意',
      state: 'ready',
      mediaKey: 'key',
      url: 'https://img.example/i/copy.png'
    };
    const result = await prepareSnapshot(snapshot, 'main', read, upload, [], false, [imported]);
    expect(result.body).toContain('```js\nconst x = 1;\n```');
    expect(result.body).toContain('| A | B |');
    expect(result.body).toContain('[![示意](https://img.example/i/copy.png)](https://img.example/i/copy.png)');
    expect(result.body).toContain('![另一张](https://img.example/i/copy.png)');
    expect(read).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });
});
