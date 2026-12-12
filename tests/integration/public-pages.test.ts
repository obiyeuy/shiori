import { it, expect, afterAll, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { fileContentFixture } from '../helpers/file-content.js';
import {
  getHomeData,
  getPublicDetail,
  getPublicListing,
  publicCollection,
  publicDetailNavigation
} from '../../src/lib/server/public-queries.js';
import { rssDocument, sitemapDocument } from '../../src/lib/server/public-feed.js';
import { getPublicServices } from '../../src/lib/server/public-services.js';

const db = await testDatabase();
afterAll(() => db.end());
let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeEach(async () => {
  fixture = await fileContentFixture();
});

it('uses type-correct aliases and removes draft and future pages from public listings and details', async () => {
  const attributes = {
    title: '公开资源',
    description: '描述',
    sourceName: '来源',
    sourceUrl: 'https://example.com',
    aliases: ['old']
  };
  await fixture.document('resources/new.md', attributes);
  await fixture.document('resources/future.md', { title: '未来资源', date: '2099-01-01' });
  expect(await getPublicDetail('resource', 'old', fixture.store)).toEqual({ redirect: '/resources/new' });
  expect(await getPublicDetail('resource', 'new', fixture.store)).toHaveProperty('title', '公开资源');
  expect(await getPublicDetail('resource', 'future', fixture.store)).toBeNull();
  await fixture.document('resources/new.md', { ...attributes, draft: true });
  await fixture.store.forceReload();
  expect(await getPublicDetail('resource', 'new', fixture.store)).toBeNull();
  expect(await getPublicDetail('resource', 'old', fixture.store)).toBeNull();
  expect((await getPublicListing('resource', 1, [], fixture.store)).items).toEqual([]);
});

it('orders updates by authored dates and keeps tools visible during maintenance', async () => {
  await fixture.document('articles/article.md', { title: '文章', date: '2026-01-01' });
  await fixture.document('notes/note.md', { title: '笔记', date: '2026-01-02' });
  expect((await getHomeData(db, fixture.store)).tools).toEqual([]);
  await fixture.document('articles/article.md', { title: '文章', date: '2026-01-01' }, '普通修订');
  await fixture.store.forceReload();
  expect((await getHomeData(db, fixture.store)).updates[0].content_id).toBe('note/note');
  await fixture.document('tools/tool.md', {
    title: '维护工具',
    description: '用途',
    toolStatus: 'maintenance',
    unavailableReason: '升级'
  });
  await fixture.document('articles/article.md', { title: '文章', date: '2026-01-01', updated: '2026-01-03' });
  await fixture.store.forceReload();
  const home = await getHomeData(db, fixture.store);
  expect(home.tools).toHaveLength(1);
  expect(home.updates[0].content_id).toBe('article/article');
});

it('keeps stable RSS identifiers and canonical sitemap paths while excluding drafts and private clippings', async () => {
  await fixture.document('articles/article.md', {
    title: '文章',
    aliases: ['old-article'],
    rssId: 'urn:uuid:stable-import-id',
    tags: ['公开标签']
  });
  await fixture.document('tools/tool.md', { title: '工具', toolStatus: 'available', toolUrl: '/tools/formatter' });
  await fixture.document('resources/private.md', { title: '草稿', draft: true });
  await fixture.document('notes/future.md', { title: '未来笔记', date: '2099-01-01' });
  await fixture.document('clippings/private.md', { title: '私密收藏' });
  const rss = await rssDocument('https://example.com', fixture.store),
    sitemap = await sitemapDocument('https://example.com', fixture.store);
  expect(rss).toContain('<guid isPermaLink="false">urn:uuid:stable-import-id</guid>');
  expect(rss).toContain('/articles/article');
  expect(rss).not.toContain('/tools/tool');
  expect(sitemap).toContain('/tools/tool');
  expect(sitemap).toContain('/tags/' + encodeURIComponent('公开标签'));
  for (const path of ['/resources/private', '/notes/future', '/clippings/private', '/articles/old-article']) {
    expect(rss).not.toContain(path);
    expect(sitemap).not.toContain(path);
  }
});

it('validates tag syntax and paginates public tag and series collections with accurate empty-page totals', async () => {
  await expect(getPublicListing('article', 1, [' '], fixture.store)).rejects.toThrow('无效标签');
  for (let index = 0; index < 21; index++)
    await fixture.document('articles/collection-' + index + '.md', {
      title: '分页 ' + index,
      tags: ['分页标签'],
      series: '分页系列',
      order: index
    });
  for (const [kind, name] of [
    ['tag', '分页标签'],
    ['series', '分页系列']
  ] as const) {
    const first = await publicCollection(kind, name, 1, fixture.store),
      second = await publicCollection(kind, name, 2, fixture.store),
      empty = await publicCollection(kind, name, 3, fixture.store);
    expect(first?.items).toHaveLength(20);
    expect(second?.items).toHaveLength(1);
    expect(second?.total).toBe(21);
    expect(empty).toMatchObject({ items: [], total: 21 });
    expect(new Set([...first!.items, ...second!.items].map((item) => item.content_id)).size).toBe(21);
  }
  expect(await publicCollection('tag', '不存在的标签', 1, fixture.store)).toBeNull();
  expect((await getPublicListing('article', 1, ['不存在的标签'], fixture.store)).total).toBe(0);
});

it('follows frontmatter series order and excludes draft members from navigation', async () => {
  for (let index = 0; index < 3; index++)
    await fixture.document('notes/series-' + index + '.md', {
      title: '系列 ' + index,
      series: '公开系列',
      order: index,
      draft: index === 1
    });
  const navigation = await publicDetailNavigation('note/series-0', 'note', '公开系列', fixture.store);
  expect(navigation.series?.total).toBe(2);
  expect(navigation.series?.next?.content_id).toBe('note/series-2');
  expect(navigation.series?.previous).toBeNull();
  expect(navigation.related.some((item) => item.content_id === 'note/series-1')).toBe(false);
});

it('preserves manual featured order using file keys and imported identifiers and excludes other types', async () => {
  await fixture.document('articles/first.md', { title: '第一篇', id: 'imported-first' });
  await fixture.document('notes/second.md', { title: '第二篇' });
  await fixture.document('notes/draft.md', { title: '草稿', draft: true });
  await fixture.document('tools/tool.md', { title: '工具' });
  await db.query(
    "INSERT INTO site_settings(key,value) VALUES('featured-content',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [JSON.stringify(['note/second', 'tool/tool', 'imported-first', 'note/draft', 'article/missing'])]
  );
  expect((await getHomeData(db, fixture.store)).featured.map((row) => row.content_id)).toEqual([
    'note/second',
    'imported-first'
  ]);
  await expect(getPublicListing('constructor', 1, [], fixture.store)).rejects.toThrow('无效内容类型');
});
it('returns only the public Termix gateway and never the legacy or private service directory', async () => {
  const hidden = randomUUID(),
    visible = randomUUID(),
    legacy = randomUUID();
  await db.query(
    "INSERT INTO service_links(id,name,url,status,host,deployment,compose_path,is_public,public_name,public_description,public_url,public_category,sort_order) VALUES($1,'内部 Termix','http://10.0.0.1:9000','available','tx-vm','Docker','/srv/hidden.yml',false,'Termix','内部入口','http://10.0.0.1:9000','运维',0),($2,'旧服务','http://10.0.0.2:9000','maintenance','hw-singapore','Docker Compose','/srv/legacy.yml',true,'旧服务','旧目录','https://legacy.example.com','工具',2)",
    [hidden, legacy]
  );
  expect(await getPublicServices(db)).toEqual([]);
  await db.query(
    "INSERT INTO service_links(id,name,url,status,host,deployment,compose_path,is_public,public_name,public_description,public_url,public_category,sort_order) VALUES($1,'腾讯云 Termix','http://10.0.0.3:8080','unchecked','tx-vm','Docker Compose','/opt/termix/compose.yaml',true,'Termix','统一管理入口','http://100.127.175.51:8080/','运维',0)",
    [visible]
  );
  const entry = await getPublicServices(db);
  expect(entry).toEqual([
    {
      public_name: 'Termix',
      public_description: '统一管理入口',
      public_url: 'http://100.127.175.51:8080/'
    }
  ]);
  expect(JSON.stringify(entry)).not.toContain('10.0.0.');
  expect(JSON.stringify(entry)).not.toContain('legacy.example.com');
  expect(JSON.stringify(entry)).not.toContain('tx-vm');
  expect(JSON.stringify(entry)).not.toContain('compose_path');
  expect(JSON.stringify(entry)).not.toContain('status');
});
