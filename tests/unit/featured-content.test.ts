import { expect, it } from 'vitest';
import { fileContentFixture } from '../helpers/file-content.js';
import { parseFrontmatter, serializeFrontmatter } from '../../src/lib/server/content/frontmatter.js';
import { getHomeData } from '../../src/lib/server/public-queries.js';

it('defaults featured to false and requires a boolean frontmatter field', () => {
  expect(parseFrontmatter('# A', 'article').attributes.featured).toBe(false);
  expect(parseFrontmatter('---\nfeatured: true\n---\n# A', 'article').attributes.featured).toBe(true);
  expect(() => parseFrontmatter('---\nfeatured: "true"\n---\n# A', 'article')).toThrow();
});
it('selects the newest three featured articles and notes separately from projects', async () => {
  const fixture = await fileContentFixture();
  for (let index = 0; index < 5; index++) {
    await fixture.document(`${index % 2 ? 'notes' : 'articles'}/item-${index}.md`, {
      title: `文章 ${index}`,
      date: `2026-01-0${index + 1}`,
      featured: true
    });
    await fixture.document(`projects/work-${index}.md`, {
      title: `作品 ${index}`,
      date: `2026-01-0${index + 1}`,
      featured: true
    });
  }
  await fixture.document('notes/unselected.md', { title: '非精选', date: '2026-01-10' });
  await fixture.document('notes/draft.md', { title: '草稿', featured: true, draft: true });
  await fixture.document('articles/future.md', { title: '未来', featured: true, date: '2099-01-01' });
  await fixture.document('tools/tool.md', { title: '工具', featured: true });
  const result = await getHomeData(fixture.store);
  expect(result.featured.map((item) => item.slug)).toEqual(['item-4', 'item-3', 'item-2']);
  expect(result.projects.map((item) => item.slug)).toEqual(['work-4', 'work-3', 'work-2']);
  expect((await fixture.store.getSnapshot()).documents.find((doc) => doc.key === 'article/item-4')?.featured).toBe(
    true
  );
});

it('serializes frontmatter for file fixtures and the local clipping CLI', () => {
  const attributes = { title: '序列化', featured: true, tags: ['本地', '测试'], optional: undefined };
  expect(parseFrontmatter(serializeFrontmatter(attributes, '正文'), 'article')).toMatchObject({
    attributes: { title: '序列化', featured: true, tags: ['本地', '测试'] },
    body: '\n正文\n'
  });
  expect(serializeFrontmatter(attributes)).not.toContain('undefined');
});
