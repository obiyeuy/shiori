import { afterAll, beforeEach, expect, it } from 'vitest';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { fileContentFixture } from '../helpers/file-content.js';
import { getHomeData, getPublicListing, publicCollection } from '../../src/lib/server/public-queries.js';
import { searchPublic } from '../../src/lib/server/search/query.js';

const db = await testDatabase();
afterAll(() => db.end());
let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeEach(async () => {
  fixture = await fileContentFixture();
});

it('keeps usable directory URLs in all compact public card projections', async () => {
  const fixtures = [
    {
      type: 'tool',
      directory: 'tools',
      slug: 'directory-tool',
      title: '目录工具',
      description: '工具说明',
      toolStatus: 'available',
      toolUrl: '/tools/formatter'
    },
    {
      type: 'resource',
      directory: 'resources',
      slug: 'directory-resource',
      title: '目录资源',
      description: '资源说明',
      sourceName: '来源',
      sourceUrl: 'https://example.com/reference'
    },
    {
      type: 'project',
      directory: 'projects',
      slug: 'directory-project',
      title: '目录作品',
      description: '作品说明',
      projectStatus: 'completed',
      demoUrl: 'https://example.com/demo',
      codeUrl: 'https://example.com/source'
    }
  ];
  for (const { type, directory, slug, ...attributes } of fixtures) {
    const id = `${type}/${slug}`;
    await fixture.document(
      `${directory}/${slug}.md`,
      { ...attributes, summary: '目录共同词', tags: ['公开目录'] },
      '作品正文'.repeat(1000)
    );
    await fixture.store.forceReload();
    if (type === 'project')
      await db.query(
        "INSERT INTO site_settings(key,value) VALUES('home-projects',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [JSON.stringify([id])]
      );
    const home = await getHomeData(db, fixture.store),
      listing = await getPublicListing(type, 1, [], fixture.store),
      collection = await publicCollection('tag', '公开目录', 1, fixture.store),
      search = await searchPublic({ q: '目录共同词' }, fixture.store);
    const homeCards = type === 'tool' ? [home.tools] : type === 'project' ? [home.projects] : [];
    for (const cards of [...homeCards, listing.items, collection!.items, search.items]) {
      const card = cards.find((item) => item.content_id === id)!;
      const expected =
        type === 'tool' ? attributes.toolUrl : type === 'resource' ? attributes.sourceUrl : attributes.demoUrl;
      const field = type === 'tool' ? 'toolUrl' : type === 'resource' ? 'sourceUrl' : 'demoUrl';
      expect(card.payload[field]).toBe(expected);
      expect(card.payload).not.toHaveProperty('body');
      expect(card).not.toHaveProperty('body_text');
      if (type === 'project') expect(card.payload.codeUrl).toBe(attributes.codeUrl);
    }
  }
  await fixture.document('tools/directory-unavailable-tool.md', {
    title: '停用目录工具',
    description: '停用说明',
    toolStatus: 'retired',
    unavailableReason: '已归档',
    toolUrl: 'https://example.com/retired'
  });
  await fixture.store.forceReload();
  expect(
    (await getPublicListing('tool', 1, [], fixture.store)).items.find(
      (item) => item.slug === 'directory-unavailable-tool'
    )!.payload
  ).not.toHaveProperty('toolUrl');
});

it('searches authored metadata with explicit summaries and escapes highlighted detail snippets', async () => {
  await fixture.document(
    'projects/detail-description.md',
    {
      title: '作品条目',
      summary: '显式摘要',
      description: 'DescriptionNeedle Ｎｏｄｅ.js 100% _ <script>literal</script>',
      projectStatus: 'completed'
    },
    '普通正文'
  );
  await fixture.document(
    'resources/detail-source.md',
    {
      title: '资料条目',
      summary: '显式摘要',
      description: '普通说明',
      sourceName: 'SourceNeedle C++',
      sourceUrl: 'https://example.com/source',
      author: 'AuthorNeedle'
    },
    '普通正文'
  );
  await fixture.document(
    'tools/detail-unavailable.md',
    {
      title: '工具条目',
      summary: '显式摘要',
      description: '普通说明',
      toolStatus: 'maintenance',
      unavailableReason: 'UnavailableNeedle C#'
    },
    '普通正文'
  );
  await fixture.document('notes/detail-title.md', { title: 'DescriptionNeedle' }, '普通正文');
  const queries: [string, string][] = [
    ['DescriptionNeedle', 'project/detail-description'],
    ['SourceNeedle', 'resource/detail-source'],
    ['UnavailableNeedle', 'tool/detail-unavailable'],
    ['AuthorNeedle', 'resource/detail-source'],
    ['Node.js 100% _', 'project/detail-description'],
    ['C++', 'resource/detail-source'],
    ['C#', 'tool/detail-unavailable']
  ];
  for (const [q, id] of queries) {
    const result = await searchPublic({ q }, fixture.store);
    expect(result.error).toBeNull();
    const item = result.items.find((item) => item.content_id === id);
    expect(item, `detail text missing for ${q}`).toBeDefined();
    const snippet = item!.snippet
      .replaceAll(/<\/?mark>/g, '')
      .normalize('NFKC')
      .toLowerCase();
    for (const term of q.toLowerCase().split(' ')) expect(snippet).toContain(term);
    expect(item!.snippet).not.toContain('<script>');
    expect(item).not.toHaveProperty('search_details');
    expect(item).not.toHaveProperty('__search_details');
  }
  const description = await searchPublic({ q: 'DescriptionNeedle' }, fixture.store);
  expect(description.items.map((item) => item.content_id)).toEqual(['note/detail-title', 'project/detail-description']);
  expect(description.items[1].snippet).toContain('&lt;script&gt;');
  await fixture.document('resources/private.md', { title: '草稿来源', sourceName: 'DraftSourceNeedle', draft: true });
  await fixture.document('tools/detail-unavailable.md', {
    title: '工具条目',
    unavailableReason: 'UnavailableNeedle C#',
    draft: true
  });
  await fixture.store.forceReload();
  expect((await searchPublic({ q: 'DraftSourceNeedle' }, fixture.store)).items).toEqual([]);
  expect((await searchPublic({ q: 'UnavailableNeedle' }, fixture.store)).items).toEqual([]);
});

it('resolves bundled public and private images without exposing clipping or draft metadata in public groups', async () => {
  const image = await sharp({ create: { width: 24, height: 16, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  await fixture.put('articles/bundled/assets/cover.png', image);
  await fixture.document(
    'articles/bundled/index.md',
    { title: '本地图片', cover: 'assets/cover.png', tags: ['公开图片'] },
    '![说明](assets/cover.png)'
  );
  await fixture.document('notes/private.md', { title: '私密草稿唯一词', draft: true, tags: ['草稿标签'] });
  await fixture.put('clippings/saved/assets/cover.png', image);
  await fixture.document(
    'clippings/saved/index.md',
    { title: '私密收藏唯一词', tags: ['收藏标签'] },
    '![私人图片](assets/cover.png)'
  );
  const snapshot = await fixture.store.getSnapshot(),
    clippings = await fixture.clippings.getSnapshot();
  expect(snapshot.warnings).toEqual([]);
  expect(clippings.warnings).toEqual([]);
  expect(snapshot.tags.map((tag) => tag.name)).toEqual(['公开图片']);
  expect(snapshot.drafts).toBe(1);
  const listing = await getPublicListing('article', 1, [], fixture.store);
  expect(listing.items[0].payload).toMatchObject({
    coverUrl: '/content-assets/articles/bundled/assets/cover.png',
    coverWidth: 24,
    coverHeight: 16
  });
  const clipping = await fixture.clippings.get('saved');
  expect(clipping?.sections[0].html).toContain('/clippings-assets/saved/assets/cover.png');
  for (const q of ['私密草稿唯一词', '私密收藏唯一词'])
    expect((await searchPublic({ q }, fixture.store)).items).toEqual([]);
  expect(await publicCollection('tag', '收藏标签', 1, fixture.store)).toBeNull();
});
