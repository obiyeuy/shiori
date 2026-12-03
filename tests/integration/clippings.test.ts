import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { ClippingService } from '../../src/lib/server/clippings/service.js';
import { exportClipping } from '../../src/lib/server/clippings/export.js';
const db = await testDatabase();
afterAll(() => db.end());
const userId = randomUUID(),
  sessionId = randomUUID();
await db.query("INSERT INTO users(id,role,github_numeric_id) VALUES($1,'owner','1001')", [userId]);
await db.query(
  'INSERT INTO sessions(id,user_id,token_digest,created_at,last_seen_at,reauthenticated_at) VALUES($1,$2,$3,now(),now(),now())',
  [sessionId, userId, randomUUID()]
);
const owner = { userId, sessionId, reauthenticatedAt: new Date() };
let body = '<p>第一次保存的完整正文，应该能被全文搜索到。</p>',
  error = false;
const read = async (url: string) => {
  if (error) throw new Error('来源无法访问');
  return {
    bytes: Buffer.from(
      JSON.stringify({
        title: '值得收藏的帖子',
        post_stream: { posts: [{ id: 1, post_number: 1, username: 'author', cooked: body }], stream: [1] },
        posts_count: 1
      })
    ),
    url,
    contentType: 'application/json'
  };
};
const service = new ClippingService(db, { read });
describe('persistent web clippings', () => {
  it('deduplicates links, retains immutable versions and keeps notes when refreshing', async () => {
    const first = await service.add(owner, {
      url: 'https://linux.do/t/topic/12',
      mode: 'main',
      collection: '测试资料'
    });
    const duplicate = await service.add(owner, { url: 'https://linux.do/t/12/1?u=foo' });
    expect(duplicate).toEqual({ id: first.id, duplicate: true });
    await service.capture(owner, first.id);
    const before = await service.get(first.id);
    expect(before.clipping.status).toBe('saved');
    expect(before.version?.body_text).toContain('完整正文');
    await service.edit(owner, first.id, {
      collection: '测试资料',
      tags: ['支付', '指南'],
      notes: '这是自己的实践笔记',
      archived: false
    });
    expect((await service.capture(owner, first.id)).unchanged).toBe(true);
    body = '<p>作者更新后的正文</p>';
    await service.capture(owner, first.id);
    const after = await service.get(first.id);
    expect(after.history).toHaveLength(2);
    expect(after.clipping.notes).toBe('这是自己的实践笔记');
    expect((await service.get(first.id, before.version!.id)).version?.body_text).toContain('第一次保存');
    expect((await service.list({ q: '作者更新', tag: '指南' })).items[0].id).toBe(first.id);
    await expect(
      db.query("UPDATE clipping_versions SET title='覆盖历史' WHERE id=$1", [before.version!.id])
    ).rejects.toThrow('immutable');
    error = true;
    await expect(service.capture(owner, first.id)).rejects.toThrow('来源无法访问');
    const failed = await service.get(first.id);
    expect(failed.version?.id).toBe(after.version?.id);
    expect(failed.clipping.last_error).toContain('无法访问');
    error = false;
    const content = await service.makeResourceDraft(owner, first.id);
    const draft = (await db.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload;
    expect(draft.body).toContain('作者更新');
    expect(draft.body).not.toContain('自己的实践笔记');
    expect(
      (await db.query('SELECT public_version_id FROM content_items WHERE id=$1', [content])).rows[0].public_version_id
    ).toBeNull();
  });
  it('keeps a failed source record without inventing a saved body', async () => {
    const item = await service.add(owner, { url: 'https://linux.do/t/topic/1493353', mode: 'main' });
    error = true;
    await expect(service.capture(owner, item.id)).rejects.toThrow();
    error = false;
    const result = await service.get(item.id);
    expect(result.clipping.status).toBe('failed');
    expect(result.version).toBeNull();
  });
  it('rejects a revoked session before contacting any source', async () => {
    await expect(
      service.add({ ...owner, sessionId: randomUUID() }, { url: 'https://example.com/article' })
    ).rejects.toThrow('会话');
  });
  it('exports independent HTML, Markdown, metadata and image-host copies', async () => {
    const imageBytes = Buffer.from('image content');
    const item = await service.add(owner, { url: 'https://linux.do/t/99', mode: 'main' });
    const imageService = new ClippingService(db, {
      read: async (url) =>
        url.endsWith('.png')
          ? { bytes: imageBytes, url, contentType: 'image/png' }
          : {
              bytes: Buffer.from(
                JSON.stringify({
                  title: '图片收藏',
                  post_stream: {
                    posts: [
                      {
                        id: 1,
                        post_number: 1,
                        username: 'author',
                        cooked: '<p>图片文章正文</p><img src="https://cdn.example/a.png" alt="示意">'
                      }
                    ],
                    stream: [1]
                  }
                })
              ),
              url,
              contentType: 'application/json'
            },
      upload: async () => ({
        key: randomUUID(),
        name: 'a.png',
        mime: 'image/png',
        bytes: imageBytes.length,
        state: 'ready',
        error: null,
        animated: false,
        width: 1,
        height: 1,
        url: 'https://img.example/i/a.png'
      })
    });
    await imageService.capture(owner, item.id);
    const { clipping, version } = await imageService.get(item.id);
    expect(version!.manifest.images[0].sha256).toBe(createHash('sha256').update(imageBytes).digest('hex'));
    const visited: string[] = [];
    const zip = await exportClipping(clipping, version!, async (url) => {
      visited.push(url);
      return { bytes: imageBytes, url, contentType: 'image/png' };
    });
    expect(zip.subarray(0, 2).toString()).toBe('PK');
    expect(visited).toEqual(['https://img.example/i/a.png']);
    await expect(
      exportClipping(clipping, version!, async () => {
        throw new Error('图床离线');
      })
    ).rejects.toThrow('完整导出未完成');
  });
});
