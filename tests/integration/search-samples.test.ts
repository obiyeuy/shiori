import { beforeEach, it, expect } from 'vitest';
import { rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileContentFixture } from '../helpers/file-content.js';
import { searchPublic } from '../../src/lib/server/search/query.js';

let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
const ids = { A: 'article/a', B: 'note/b', C: 'note/c', D: 'moment/d', G: 'tool/g', H: 'project/h', I: 'resource/i' };
beforeEach(async () => {
  fixture = await fileContentFixture();
  await fixture.document('articles/a.md', { title: 'PostgreSQL 中文搜索', tags: ['数据库'] }, 'pg_trgm 索引');
  await fixture.document('notes/b.md', { title: '索引实践' }, 'PostgreSQL 中文搜索与 pg_trgm');
  await fixture.document('notes/c.md', { title: 'C++ 与 C#' }, 'Node.js 100% _ literal');
  await fixture.document('moments/d.md', {}, '今天给站点增加了搜索');
  await fixture.document('articles/e.md', { title: '草稿唯一词海盐', draft: true }, '海盐');
  await fixture.document('articles/f.md', { title: '未来唯一词琥珀', date: '2099-01-01' }, '琥珀');
  await fixture.document('tools/g.md', {
    title: 'JSON 格式化',
    description: '检查 JSON 文本',
    toolStatus: 'available',
    toolUrl: 'https://example.com'
  });
  await fixture.document(
    'projects/h.md',
    { title: '个人站实验', description: '用 SvelteKit 搭建个人站', projectStatus: 'completed' },
    '项目正文'
  );
  await fixture.document('resources/i.md', {
    title: '数据库手册',
    description: 'PostgreSQL 参考资料',
    sourceName: '手册',
    sourceUrl: 'https://example.com'
  });
  await fixture.document('clippings/private.md', { title: '私有收藏松针' });
});
const resultIds = async (q: string, type?: string[], tag?: string[]) =>
  (await searchPublic({ q, type, tag }, fixture.store)).items.map((item) => item.content_id);

it('S01–S07 literal Chinese/Latin/NFKC/punctuation and title-first ranking', async () => {
  expect(await resultIds('中文搜索')).toEqual([ids.A, ids.B]);
  expect(new Set(await resultIds('PostgreSQL pg_trgm'))).toEqual(new Set([ids.A, ids.B]));
  expect(new Set(await resultIds('ｐｏｓｔｇｒｅｓｑｌ'))).toEqual(new Set([ids.A, ids.B, ids.I]));
  for (const q of ['C++', 'C#', 'Node.js', '%', '_'])
    expect(await resultIds(q)).toEqual(q === '_' ? expect.arrayContaining([ids.C]) : [ids.C]);
  expect(new Set(await resultIds('索'))).toEqual(new Set([ids.A, ids.B, ids.D]));
  expect(new Set(await resultIds('pg_trgm'))).toEqual(new Set([ids.A, ids.B]));
});

it('S08–S13 filters, private isolation and Markdown publication changes', async () => {
  expect(await resultIds('PostgreSQL', ['resource'])).toEqual([ids.I]);
  expect(await resultIds('PostgreSQL', [], ['数据库'])).toEqual([ids.A]);
  for (const q of ['海盐', '琥珀', '松针']) expect(await resultIds(q)).toEqual([]);
  await fixture.document('articles/private-edit.md', { title: '未发布修订', draft: true }, '水杉 pg_trgm');
  await fixture.store.forceReload();
  expect(await resultIds('水杉')).toEqual([]);
  await fixture.document('articles/a.md', { title: 'PostgreSQL 中文搜索', tags: ['数据库'] }, '水杉 pg_trgm');
  await fixture.store.forceReload();
  expect(await resultIds('水杉')).toEqual([ids.A]);
  expect(await resultIds('JSON')).toEqual([ids.G]);
  expect(await resultIds('SvelteKit')).toEqual([ids.H]);
});

it('S14–S16 validates filters and preserves stable totals and the previous snapshot during filesystem failures', async () => {
  for (const input of [
    { q: 'a b c d e f g h i' },
    { q: 'x', type: ['private'] },
    { q: 'x', type: ['constructor'] },
    { q: 'x', tag: [''] },
    { q: 'x', page: 0 }
  ])
    await expect(searchPublic(input, fixture.store)).rejects.toThrow();
  expect(await resultIds('PostgreSQL', [], ['不存在的标签'])).toEqual([]);
  for (let index = 0; index < 21; index++)
    await fixture.document(
      `notes/page-${String(index).padStart(2, '0')}.md`,
      { title: `分页样例 ${index}` },
      '分页样例'
    );
  await fixture.store.forceReload();
  const first = await searchPublic({ q: '分页样例' }, fixture.store),
    second = await searchPublic({ q: '分页样例', page: 2 }, fixture.store),
    empty = await searchPublic({ q: '分页样例', page: 3 }, fixture.store);
  expect(first.total).toBe(21);
  expect(first.items).toHaveLength(20);
  expect(second.items).toHaveLength(1);
  expect(empty).toMatchObject({ total: 21, items: [], error: null });
  expect(new Set([...first.items, ...second.items].map((item) => item.content_id)).size).toBe(21);
  expect((await searchPublic({ q: '分页样例' }, fixture.store)).items).toEqual(first.items);
  const notes = resolve(fixture.root, 'notes'),
    unavailable = resolve(fixture.root, 'notes-unavailable');
  await rename(notes, unavailable);
  try {
    const snapshot = await fixture.store.forceReload();
    expect(snapshot.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ path: fixture.root })]));
    expect((await searchPublic({ q: '分页样例' }, fixture.store)).total).toBe(21);
  } finally {
    await rename(unavailable, notes);
  }
  expect((await fixture.store.forceReload()).warnings).toEqual([]);
});
