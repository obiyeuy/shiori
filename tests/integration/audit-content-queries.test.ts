import { beforeEach, expect, it, vi } from 'vitest';
import { getPublicDetail, getPublicListing, getPublicUpdates } from '../../src/lib/server/public-queries.js';
import { fileContentFixture } from '../helpers/file-content.js';

let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeEach(async () => {
  fixture = await fileContentFixture();
});

it('keeps the 101st Markdown document reachable through stable compact pages and full details', async () => {
  const body = '历史正文'.repeat(1000);
  for (let index = 0; index < 101; index++)
    await fixture.document(
      `articles/page-${String(index).padStart(3, '0')}.md`,
      { title: `文章 ${index}`, tags: ['分页元信息'] },
      body
    );
  const found: string[] = [];
  for (let page = 1; page <= 6; page++) {
    const result = await getPublicListing('article', page, [], fixture.store);
    expect(result.total).toBe(101);
    expect(result.items).toHaveLength(page === 6 ? 1 : 20);
    for (const card of result.items) {
      expect(card.tag_names).toEqual(['分页元信息']);
      expect(card).not.toHaveProperty('body_text');
      expect(card).not.toHaveProperty('rendered_html');
      expect(card.payload).not.toHaveProperty('body');
      found.push(card.slug);
    }
  }
  expect(found).toEqual(Array.from({ length: 101 }, (_, index) => `page-${String(index).padStart(3, '0')}`));
  expect(new Set(found).size).toBe(101);
  expect(await getPublicListing('article', 7, [], fixture.store)).toMatchObject({ total: 101, items: [] });
  const detail = await getPublicDetail('article', found[100], fixture.store);
  expect(detail).toHaveProperty('payload.body', '\n' + body + '\n');
  expect(detail).toHaveProperty('rendered_html');
});

it('reads one immutable snapshot per public page and replaces it atomically after an edit', async () => {
  for (let index = 0; index < 27; index++)
    await fixture.document(`notes/paged-${String(index).padStart(2, '0')}.md`, {
      title: `笔记 ${index}`,
      tags: ['分页元信息']
    });
  const original = await fixture.store.getSnapshot();
  const read = vi.spyOn(fixture.store, 'getSnapshot');
  for (const query of [
    () => getPublicListing('note', 1, [], fixture.store),
    () => getPublicUpdates(1, fixture.store)
  ]) {
    read.mockClear();
    const result = await query();
    expect(read).toHaveBeenCalledOnce();
    expect(result.total).toBe(27);
    expect(result.items).toHaveLength(20);
    expect(result.items.map((item) => item.slug)).toEqual(original.documents.slice(0, 20).map((doc) => doc.row.slug));
  }
  await fixture.document('notes/paged-00.md', { title: '已修订', tags: ['新标签'], updated: '2026-02-01' }, '修订正文');
  const current = await fixture.store.forceReload();
  expect(current.revisionKey).not.toBe(original.revisionKey);
  expect(original.documents[0].row.title).toBe('笔记 0');
  expect(original.documents[0].row.tag_names).toEqual(['分页元信息']);
  expect(Object.isFrozen(original.documents[0].row)).toBe(true);
  expect((await getPublicUpdates(1, fixture.store)).items[0]).toMatchObject({ title: '已修订', tag_names: ['新标签'] });
});

it('reports invalid files and unresolved local assets without leaking drafts or breaking public queries', async () => {
  await fixture.document(
    'projects/missing-assets.md',
    { title: '缺图作品', cover: 'missing.png', tags: ['作品'] },
    '![缺图](assets/missing.png)'
  );
  await fixture.document('projects/private.md', { title: '私有作品', draft: true, tags: ['私有'] });
  await fixture.put('projects/invalid.md', '---\ntitle: [invalid]\n---\n正文');
  const snapshot = await fixture.store.getSnapshot();
  expect(snapshot.drafts).toBe(1);
  expect(snapshot.warnings).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ message: expect.stringContaining('未解析图片') }),
      expect.objectContaining({ message: expect.stringContaining('未解析封面') }),
      expect.objectContaining({ path: expect.stringContaining('invalid.md') })
    ])
  );
  const listing = await getPublicListing('project', 1, [], fixture.store);
  expect(listing.total).toBe(1);
  expect(listing.items[0]).toMatchObject({ title: '缺图作品', tag_names: ['作品'] });
  expect(listing.items[0].payload).not.toHaveProperty('coverUrl');
  expect(await getPublicDetail('project', 'private', fixture.store)).toBeNull();
});
