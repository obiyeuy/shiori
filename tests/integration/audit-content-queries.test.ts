import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { EditorService } from '../../src/lib/server/content/editor.js';
import { getPublicListing, getPublicUpdates } from '../../src/lib/server/public-queries.js';
import { workspaceList } from '../../src/lib/server/workspace/lists.js';

const db = await testDatabase();
afterAll(() => db.end());
const repo = new ContentRepository(db),
  editor = new EditorService(db);

it('keeps the 101st snapshot reachable through stable summary pages without loading any bodies', async () => {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '当前稿', body: '当前正文' }, 0);
  const versions = (
    await db.query(
      `INSERT INTO versions(id,content_id,revision,payload,published_at,created_at,source)
  SELECT gen_random_uuid(),$1,n,jsonb_build_object('type','article','title','版本 '||n,'body',repeat('历史正文',1000)),now(),'2026-10-20 10:00:00.123456+00','manual'
  FROM generate_series(1,101) n RETURNING id`,
      [id]
    )
  ).rows
    .map((row) => row.id)
    .sort()
    .reverse();
  const found: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await editor.history(id, cursor);
    expect(page).toHaveProperty('items');
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.length).toBeLessThanOrEqual(20);
    for (const item of page.items) {
      expect(item).not.toHaveProperty('payload');
      expect(item).not.toHaveProperty('body');
      found.push(item.id);
    }
    cursor = page.nextCursor;
    expect(page.hasMore).toBe(cursor !== null);
  } while (cursor);
  expect(found).toEqual(versions);
  expect(new Set(found).size).toBe(101);
  const detail = await editor.version(id, versions[100]);
  expect(detail.payload.body).toBe('历史正文'.repeat(1000));
  expect(await editor.exportMarkdown(id, versions[100])).toBe('历史正文'.repeat(1000));
  expect(await editor.restoreVersion(id, versions[100], 0)).toMatchObject({ kind: 'conflict', serverRevision: 1 });
  expect(await editor.restoreVersion(id, versions[100], 1)).toEqual({ revision: 2 });
  const other = await repo.createContent('article');
  await expect(editor.version(other, versions[100])).rejects.toThrow('版本不存在');
  await expect(editor.history(other, versions[100])).rejects.toThrow('历史游标无效');
});

it('constructs card metadata for only the twenty selected public rows', async () => {
  const ids: string[] = [];
  const tag = randomUUID();
  await db.query('INSERT INTO tags(id,name) VALUES($1,$2)', [tag, '分页元信息']);
  for (let index = 0; index < 27; index++) {
    const id = randomUUID(),
      version = randomUUID();
    ids.push(id);
    await db.query("INSERT INTO content_items(id,type,first_published_at) VALUES($1,'note',$2)", [
      id,
      new Date(Date.UTC(2026, 9, 1, 0, index))
    ]);
    await db.query("INSERT INTO versions(id,content_id,revision,payload,published_at) VALUES($1,$2,1,'{}',now())", [
      version,
      id
    ]);
    await db.query('UPDATE content_items SET public_version_id=$2 WHERE id=$1', [id, version]);
    await db.query(
      "INSERT INTO public_content(content_id,version_id,type,slug,title,summary,body_text,rendered_html,payload,published_at,rss_id) VALUES($1,$2,'note',$3,$3,'摘要',$4,'','{}',now(),$5)",
      [id, version, 'paged-' + index, '长正文'.repeat(1000), 'urn:uuid:' + id]
    );
    await db.query('INSERT INTO version_tags(version_id,tag_id,name_snapshot) VALUES($1,$2,$3)', [
      version,
      tag,
      '分页元信息'
    ]);
    await db.query(
      "INSERT INTO publication_events(id,content_id,version_id,kind,created_at) VALUES($1,$2,$3,'first',$4)",
      [randomUUID(), id, version, new Date(Date.UTC(2026, 9, 1, 0, index))]
    );
  }
  for (const kind of ['listing', 'updates']) {
    let query = '',
      parameters: unknown[] = [];
    const proxy = {
      query: async (sql: string, args: unknown[]) => {
        query = sql;
        parameters = args;
        return db.query(sql, args);
      }
    } as unknown as Pool;
    const result = await (kind === 'listing' ? getPublicListing(proxy, 'note') : getPublicUpdates(proxy));
    expect(result.total).toBe(27);
    expect(result.items.map((item) => item.content_id)).toEqual(ids.slice().reverse().slice(0, 20));
    const plan = (await db.query('EXPLAIN (ANALYZE, FORMAT JSON) ' + query, parameters)).rows[0]['QUERY PLAN'][0].Plan;
    const tagLoops: number[] = [];
    type PlanNode = { 'Relation Name'?: string; 'Actual Loops': number; Plans?: PlanNode[] };
    const visit = (node: PlanNode) => {
      if (node['Relation Name'] === 'tags') tagLoops.push(node['Actual Loops']);
      for (const child of node.Plans ?? []) visit(child);
    };
    visit(plan);
    expect(tagLoops.length).toBeGreaterThan(0);
    expect(Math.max(...tagLoops)).toBeLessThanOrEqual(20);
  }
});

it('keeps historical text UUIDs and tags while tolerating null and missing media fields', async () => {
  const tag = randomUUID(),
    cover = randomUUID(),
    body = randomUUID(),
    gallery = randomUUID(),
    unused = randomUUID();
  await db.query('INSERT INTO tags(id,name) VALUES($1,$2)', [tag, '历史用途']);
  for (const key of [cover, body, gallery, unused])
    await db.query("INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'用途','image/webp',1,'ready')", [key]);
  const id = await repo.createContent('project');
  await repo.saveDraft(id, { title: '当前', body: '无媒体' }, 0);
  await db.query(
    "INSERT INTO versions(id,content_id,revision,payload,published_at,source) VALUES($1,$2,1,$3,now(),'manual')",
    [randomUUID(), id, { type: 'project', cover, body: '纯文本前缀' + body + '后缀', gallery: [gallery], tags: [tag] }]
  );
  await db.query(
    "INSERT INTO versions(id,content_id,revision,payload,published_at,source) VALUES($1,$2,1,$3,now(),'manual')",
    [randomUUID(), id, { type: 'project', cover: null, body: null, gallery: null, tags: null }]
  );
  let query = '',
    parameters: unknown[] = [];
  const proxy = {
    query: async (sql: string, args: unknown[]) => {
      query = sql;
      parameters = args;
      return db.query(sql, args);
    }
  } as unknown as Pool;
  const result = await workspaceList(proxy, 'media', 1, { tag });
  expect(result.total).toBe(3);
  expect(new Set(result.items.map((item) => item.key))).toEqual(new Set([cover, body, gallery]));
  const plan = (await db.query('EXPLAIN (ANALYZE, FORMAT JSON) ' + query, parameters)).rows[0]['QUERY PLAN'][0].Plan;
  const scans: number[] = [];
  type PlanNode = { 'Relation Name'?: string; 'Actual Loops': number; Plans?: PlanNode[] };
  const visit = (node: PlanNode) => {
    if (['drafts', 'versions'].includes(node['Relation Name'] ?? '')) scans.push(node['Actual Loops']);
    for (const child of node.Plans ?? []) visit(child);
  };
  visit(plan);
  expect(scans.length).toBeGreaterThan(0);
  expect(Math.max(...scans)).toBeLessThanOrEqual(1);
  expect((await workspaceList(db, 'media', 1, { tag, usage: 'cover' })).items.map((item) => item.key)).toEqual([cover]);
  expect(
    new Set((await workspaceList(db, 'media', 1, { tag, usage: 'content' })).items.map((item) => item.key))
  ).toEqual(new Set([body, gallery]));
  expect((await workspaceList(db, 'media', 1, { usage: 'unused' })).items.map((item) => item.key)).toEqual([unused]);
});
