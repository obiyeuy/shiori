import { expect, it } from 'vitest';
import { fileContentFixture } from '../helpers/file-content';
import { getPublicDetail, publicDetailNavigation } from '../../src/lib/server/public-queries';

it('builds chronological and series neighbors exclusively from published articles', async () => {
  const fixture = await fileContentFixture();
  for (const [slug, date, extra] of [
    ['older', '2026-01-01', {}],
    ['current', '2026-02-01', { related: ['article/private', 'article/scheduled'] }],
    ['newer', '2026-03-01', {}],
    ['private', '2026-02-02', { draft: true, aliases: ['secret-alias'] }],
    ['scheduled', '2099-01-01', {}]
  ] as const) {
    await fixture.document(`articles/${slug}.md`, { title: slug, date, series: '学习', ...extra }, '## 章节');
  }
  await fixture.document('notes/elsewhere.md', { title: '其他类型', date: '2026-02-02' });
  const navigation = await publicDetailNavigation('article/current', 'article', '学习', fixture.store);
  expect(navigation.series).toMatchObject({ total: 3, previous: { slug: 'older' }, next: { slug: 'newer' } });
  for (const word of ['private', 'scheduled', 'secret-alias', 'elsewhere'])
    expect(JSON.stringify(navigation)).not.toContain(word);
  expect(await getPublicDetail('article', 'private', fixture.store)).toBeNull();
  expect(await getPublicDetail('article', 'scheduled', fixture.store)).toBeNull();
  expect(await getPublicDetail('article', 'secret-alias', fixture.store)).toBeNull();
  const chronological = await publicDetailNavigation('article/current', 'article', 'unknown', fixture.store);
  expect(chronological).toMatchObject({ series: null, previous: { slug: 'newer' }, next: { slug: 'older' } });
  expect(await publicDetailNavigation('article/private', 'article', null, fixture.store)).toEqual({
    memberships: [],
    series: null,
    previous: null,
    next: null,
    related: []
  });
});
