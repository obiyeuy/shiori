import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID, createHash } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { createImportToken, authenticateImport, revokeImportToken } from '../../src/lib/server/clippings/auth.js';
import { importFromBrowser } from '../../src/lib/server/clippings/import.js';
import { ClippingService } from '../../src/lib/server/clippings/service.js';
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
const payload = () => ({
  format: 1,
  url: 'https://linux.do/t/topic/3091331/8',
  title: '实体卡资料',
  author: 'author',
  mode: 'selected',
  selection: [8],
  totalPosts: 8,
  fetchedAt: new Date().toISOString(),
  warnings: [],
  incomplete: false,
  collection: '资料',
  tags: ['指南'],
  uploads: [],
  posts: [
    { number: 1, author: 'author', html: '<p>主楼上下文</p>', url: 'https://linux.do/t/topic/3091331/1' },
    { number: 8, author: 'reply', html: '<p>第八楼内容</p>', url: 'https://linux.do/t/topic/3091331/8' }
  ]
});
describe('paired browser import', () => {
  it('imports replies without forum cookies, retains versions and notes, then rejects a revoked token', async () => {
    const paired = await createImportToken(db, owner, '测试浏览器');
    const stored = (await db.query('SELECT token_hash FROM clipping_import_tokens WHERE id=$1', [paired.id])).rows[0]
      .token_hash;
    expect(stored).not.toBe(paired.token);
    expect(stored).toBe(createHash('sha256').update(paired.token).digest('hex'));
    const actor = await authenticateImport(db, 'Bearer ' + paired.token);
    const result = await importFromBrowser(db, actor, payload());
    expect(result).toMatchObject({ partial: false, posts: 2, images: { saved: 0, total: 0 } });
    const service = new ClippingService(db);
    await service.edit(owner, result.id, {
      collection: '自己的合集',
      tags: ['自己的标签'],
      notes: '自己的笔记',
      archived: false
    });
    expect((await importFromBrowser(db, actor, payload())).unchanged).toBe(true);
    const changed = payload();
    changed.posts[1].html = '<p>第八楼更新内容</p>';
    await importFromBrowser(db, actor, changed);
    const item = await service.get(result.id);
    expect(item.history).toHaveLength(2);
    expect(item.clipping.notes).toBe('自己的笔记');
    expect(item.clipping.collection).toBe('自己的合集');
    await revokeImportToken(db, owner, paired.id);
    await expect(authenticateImport(db, 'Bearer ' + paired.token)).rejects.toThrow('无效');
    await expect(importFromBrowser(db, actor, payload())).rejects.toThrow('失效');
  });
  it('checks image receipt ownership and uses graph-host URLs without contacting the original CDN', async () => {
    const paired = await createImportToken(db, owner, '图片浏览器'),
      actor = await authenticateImport(db, 'Bearer ' + paired.token);
    const media = randomUUID(),
      receipt = randomUUID();
    await db.query(
      "INSERT INTO media(key,name,mime,bytes,state,width,height,animated) VALUES($1,'image.png','image/png',10,'ready',1,1,false)",
      [media]
    );
    for (const variant of ['display', 'original'])
      await db.query(
        "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes,provider,remote_url,remote_key,remote_album_id) VALUES($1,$2,NULL,'image/png',10,'lsky','https://img.example/i/saved.png','key',2)",
        [media, variant]
      );
    await db.query(
      'INSERT INTO clipping_import_uploads(id,token_id,source_url,media_key,sha256) VALUES($1,$2,$3,$4,$5)',
      [receipt, actor.tokenId, 'https://cdn.example/a.png', media, 'a'.repeat(64)]
    );
    const data = {
      ...payload(),
      url: 'https://linux.do/t/topic/99',
      mode: 'main',
      selection: [],
      uploads: [receipt],
      posts: [
        {
          number: 1,
          author: 'author',
          html: '<p>有图片的正文</p><img src="https://cdn.example/a.png" alt="示意">',
          url: 'https://linux.do/t/topic/99/1'
        }
      ]
    };
    const service = new ClippingService(db, {
      read: async () => {
        throw new Error('不应读取原站');
      }
    });
    const result = await importFromBrowser(db, actor, data, service);
    expect(result.images).toMatchObject({ saved: 1, total: 1 });
    expect((await service.get(result.id)).version!.body_markdown).toContain('https://img.example/i/saved.png');
    const other = await createImportToken(db, owner, '另一浏览器'),
      otherActor = await authenticateImport(db, 'Bearer ' + other.token);
    await expect(importFromBrowser(db, otherActor, data, service)).rejects.toThrow('凭证无效');
  });
  it('rejects wrong data and reports incomplete captures', async () => {
    const paired = await createImportToken(db, owner, '范围校验'),
      actor = await authenticateImport(db, 'Bearer ' + paired.token);
    const missing = { ...payload(), selection: [12] };
    await expect(importFromBrowser(db, actor, missing)).rejects.toThrow('指定楼层');
    const partial = {
      ...payload(),
      url: 'https://linux.do/t/topic/50',
      mode: 'author',
      selection: [],
      incomplete: true,
      warnings: ['有一批楼层未读取']
    };
    partial.posts = partial.posts.map((post) => ({ ...post, url: `https://linux.do/t/topic/50/${post.number}` }));
    expect((await importFromBrowser(db, actor, partial)).partial).toBe(true);
    await db.query('UPDATE clipping_import_tokens SET rate_count=120,rate_window=now() WHERE id=$1', [paired.id]);
    await expect(authenticateImport(db, 'Bearer ' + paired.token)).rejects.toThrow('频繁');
  });
});
