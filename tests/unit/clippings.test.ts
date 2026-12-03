import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { canonicalUrl, discourseTarget, selectedPosts } from '../../src/lib/server/clippings/url.js';
import { publicAddress, readRemote } from '../../src/lib/server/clippings/fetch.js';
import { cleanHtml, extractDiscourse, extractWeb, htmlToMarkdown } from '../../src/lib/server/clippings/extract.js';
import { prepareSnapshot } from '../../src/lib/server/clippings/images.js';
import type { SourceSnapshot, ClippingImage } from '../../src/lib/clippings/types.js';

const post = (number: number, author = 'owner') => ({
  id: number,
  post_number: number,
  username: author,
  name: author,
  cooked: `<p>第 ${number} 楼正文，保留有用的内容。</p>`
});
const response = (data: unknown) => ({
  bytes: Buffer.from(JSON.stringify(data)),
  url: 'https://linux.do/t/topic/12.json',
  contentType: 'application/json'
});
function snapshot(html: string): SourceSnapshot {
  return {
    format: 1,
    kind: 'discourse',
    title: '收藏测试',
    author: 'owner',
    url: 'https://linux.do/t/topic/12',
    fetchedAt: '2026-12-02T00:00:00.000Z',
    updatedAt: null,
    totalPosts: 1,
    requestedPosts: [],
    warnings: [],
    posts: [
      {
        number: 1,
        author: 'owner',
        name: '作者',
        html,
        url: 'https://linux.do/t/topic/12/1',
        createdAt: null,
        updatedAt: null
      }
    ]
  };
}
describe('clipping source identity and network boundaries', () => {
  it('deduplicates topic URLs while preserving a specific reply', () => {
    expect(canonicalUrl('https://linux.do/t/example/3091331/8?u=test#reply')).toBe(
      'https://linux.do/t/topic/3091331/8'
    );
    expect(canonicalUrl('https://linux.do/t/3091331/1')).toBe('https://linux.do/t/topic/3091331');
    expect(discourseTarget('https://linux.do/t/topic/3091331/8')).toEqual({ topic: 3091331, post: 8 });
    expect(canonicalUrl('https://example.com/article?utm_source=feed&id=3')).toBe('https://example.com/article?id=3');
    expect(selectedPosts('8，12,8')).toEqual([8, 12]);
    expect(() => selectedPosts('8,no')).toThrow();
    expect(() => canonicalUrl('https://user:pass@example.com')).toThrow();
  });
  it('blocks loopback, private, reserved and mapped addresses before fetching', async () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.1',
      '100.64.0.1',
      '169.254.169.254',
      '192.168.1.1',
      '198.19.0.1',
      '0.0.0.0',
      '::1',
      '::ffff:127.0.0.1',
      'fc00::1',
      '2001:db8::1',
      '2002:7f00::1'
    ])
      expect(publicAddress(address)).toBe(false);
    expect(publicAddress('8.8.8.8')).toBe(true);
    expect(publicAddress('2001:4860:4860::8888')).toBe(true);
    await expect(readRemote('http://127.0.0.1/secret')).rejects.toThrow('内网');
  });
});
describe('Discourse capture scope', () => {
  it('fetches later batches to find author followups beyond the first page', async () => {
    const read = vi.fn(async (url: string) =>
      url.includes('posts.json')
        ? response({ post_stream: { posts: [post(3), post(4, 'other')] } })
        : response({
            title: '论坛标题',
            posts_count: 4,
            post_stream: { posts: [post(1), post(2, 'other')], stream: [1, 2, 3, 4] }
          })
    );
    const result = await extractDiscourse('https://linux.do/t/topic/12', 'author', [], read);
    expect(result.posts.map((p) => p.number)).toEqual([1, 3]);
    expect(result.warnings).toEqual([]);
    expect(read.mock.calls[1][0]).toContain('post_ids%5B%5D=3');
  });
  it('preserves main post context and exactly the requested reply', async () => {
    const read = vi.fn(async () =>
      response({
        title: '指定楼层',
        posts_count: 12,
        post_stream: { posts: [post(1), post(8, 'reply'), post(9, 'other')], stream: [1, 8, 9] }
      })
    );
    const result = await extractDiscourse('https://linux.do/t/topic/12/8', 'selected', [8], read);
    expect(result.posts.map((p) => p.number)).toEqual([1, 8]);
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('does not claim a complete capture when a later batch fails', async () => {
    const read = vi.fn(async (url: string) => {
      if (url.includes('posts.json')) throw new Error('timeout');
      return response({ title: '测试', post_stream: { posts: [post(1)], stream: [1, 2, 3] } });
    });
    const result = await extractDiscourse('https://linux.do/t/12', 'author', [], read);
    expect(result.posts).toHaveLength(1);
    expect(result.warnings.join('')).toContain('不完整');
  });
  it('never substitutes adjacent replies for an inaccessible target', async () => {
    const read = async () => response({ title: '测试', post_stream: { posts: [post(1), post(7)], stream: [1, 7, 8] } });
    const result = await extractDiscourse('https://linux.do/t/12/8', 'selected', [8], read);
    expect(result.posts.map((p) => p.number)).toEqual([1]);
    expect(result.warnings.join('')).toContain('第 8 楼');
  });
});
describe('portable content and image-host copies', () => {
  it('keeps tables and safe links while stripping scripts and lightbox controls', () => {
    const html = cleanHtml(
      '<script>alert(1)</script><p onclick="bad()">正文<img class="emoji" alt="✅" src="/emoji.png"></p><table><thead><tr><th>名称</th></tr></thead><tbody><tr><td>内容</td></tr></tbody></table><a href="javascript:evil()">链接</a>',
      'https://linux.do/t/12'
    );
    const markdown = htmlToMarkdown(html);
    expect(html).not.toMatch(/<script|onclick|javascript:/);
    expect(markdown).toContain('✅');
    expect(markdown).toContain('| 名称 |');
  });
  it('uploads original images once and replaces both images and lightbox destinations', async () => {
    const read = vi.fn(async () => ({
      bytes: Buffer.from('image-data'),
      url: 'https://cdn.example/original.png',
      contentType: 'image/png'
    }));
    const upload = vi.fn(async () => ({
      key: '11111111-1111-4111-8111-111111111111',
      name: 'image.png',
      mime: 'image/png',
      bytes: 10,
      state: 'ready' as const,
      error: null,
      animated: false,
      width: 1,
      height: 1,
      url: 'https://img.example/i/copied.png'
    }));
    const result = await prepareSnapshot(
      snapshot(
        '<p>正文</p><a class="lightbox" href="https://cdn.example/original.png"><img src="https://cdn.example/thumb.png" alt="示意图"></a><img src="https://cdn.example/original.png" alt="第二次引用">'
      ),
      'author',
      read,
      upload
    );
    expect(upload).toHaveBeenCalledTimes(1);
    expect(result.body).toContain('https://img.example/i/copied.png');
    expect(result.body).not.toContain('https://cdn.example');
    expect(result.manifest.images[0].sha256).toBe(createHash('sha256').update('image-data').digest('hex'));
  });
  it('preserves text and explicitly marks an image upload failure', async () => {
    const result = await prepareSnapshot(
      snapshot('<p>仍然可读的正文</p><img src="https://cdn.example/a.png" alt="图片A">'),
      'main',
      async () => ({ bytes: Buffer.from('image-data'), url: 'https://cdn.example/a.png', contentType: 'image/png' }),
      async () => {
        throw new Error('图床不可用');
      }
    );
    expect(result.body).toContain('仍然可读的正文');
    expect(result.body).toContain('图片未保存');
    expect(result.body).not.toContain('![');
    expect(result.manifest.images[0]).toMatchObject({ state: 'failed', error: '图床不可用' });
  });
  it('retries only failed images without downloading or uploading existing copies', async () => {
    const read = vi.fn(),
      upload = vi.fn();
    const cached: ClippingImage = {
      source: 'https://cdn.example/a.png',
      alt: 'A',
      state: 'ready',
      mediaKey: 'key',
      url: 'https://img.example/i/a.png'
    };
    const result = await prepareSnapshot(
      snapshot('<img src="https://cdn.example/a.png" alt="A">'),
      'main',
      read,
      upload,
      [cached],
      true
    );
    expect(read).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect(result.body).toContain(cached.url);
  });
  it('extracts ordinary article text with source metadata', () => {
    const result = extractWeb(
      '<!doctype html><html><head><title>网页标题</title><meta name="author" content="文章作者"></head><body><nav>导航</nav><article><h1>网页标题</h1><p>这是值得长期保存的一篇文章。'.repeat(
        1
      ) +
        '正文内容。'.repeat(40) +
        '</p></article></body></html>',
      'https://example.com/article'
    );
    expect(result.title).toBe('网页标题');
    expect(result.author).toBe('文章作者');
    expect(result.posts[0].html).toContain('正文内容');
  });
});
