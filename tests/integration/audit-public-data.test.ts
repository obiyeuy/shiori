import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { EditorService } from '../../src/lib/server/content/editor.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
import { getHomeData, getPublicListing, publicCollection } from '../../src/lib/server/public-queries.js';
import { searchPublic } from '../../src/lib/server/search/query.js';
import { workspaceList } from '../../src/lib/server/workspace/lists.js';
import type { DraftInput } from '../../src/lib/server/content/types.js';

const db = await testDatabase();
afterAll(() => db.end());
const repo = new ContentRepository(db),
  publish = new PublicationService(db),
  editor = new EditorService(db);
const publishDraft = async (payload: DraftInput) => {
  const id = await repo.createContent(payload.type);
  await repo.saveDraft(id, payload, 0);
  await publish.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  return id;
};

it('keeps usable directory URLs in all compact public card projections', async () => {
  const tag = randomUUID();
  await db.query('INSERT INTO tags(id,name) VALUES($1,$2)', [tag, '公开目录']);
  const fixtures: DraftInput[] = [
    {
      type: 'tool',
      title: '目录工具',
      slug: 'directory-tool',
      summary: '目录共同词',
      description: '工具说明',
      toolStatus: 'available',
      toolUrl: '/tools/formatter',
      tags: [tag]
    },
    {
      type: 'resource',
      title: '目录资源',
      slug: 'directory-resource',
      summary: '目录共同词',
      description: '资源说明',
      sourceName: '来源',
      sourceUrl: 'https://example.com/reference',
      tags: [tag]
    },
    {
      type: 'project',
      title: '目录作品',
      slug: 'directory-project',
      summary: '目录共同词',
      description: '作品说明',
      body: '作品正文'.repeat(1000),
      projectStatus: 'completed',
      demoUrl: 'https://example.com/demo',
      codeUrl: 'https://example.com/source',
      tags: [tag]
    }
  ];
  for (const payload of fixtures) {
    const id = await publishDraft(payload);
    if (payload.type === 'project')
      await db.query("INSERT INTO site_settings(key,value) VALUES('home-projects',$1)", [JSON.stringify([id])]);
    const home = await getHomeData(db),
      listing = await getPublicListing(db, payload.type),
      collection = await publicCollection(db, 'tag', tag),
      search = await searchPublic(db, { q: '目录共同词' });
    const homeCards = payload.type === 'tool' ? [home.tools] : payload.type === 'project' ? [home.projects] : [];
    for (const cards of [...homeCards, listing.items, collection!.items, search.items]) {
      const card = cards.find((item) => item.content_id === id)!;
      const field = payload.type === 'tool' ? 'toolUrl' : payload.type === 'resource' ? 'sourceUrl' : 'demoUrl';
      expect(card.payload[field]).toBe(payload[field]);
      expect(card.payload).not.toHaveProperty('body');
      expect(card.payload).not.toHaveProperty('codeUrl');
      expect(card).not.toHaveProperty('body_text');
    }
  }
  const unavailable = await publishDraft({
    type: 'tool',
    title: '停用目录工具',
    slug: 'directory-unavailable-tool',
    description: '停用说明',
    toolStatus: 'retired',
    unavailableReason: '已归档',
    toolUrl: 'javascript:alert(1)'
  });
  expect(
    (await getPublicListing(db, 'tool')).items.find((item) => item.content_id === unavailable)!.payload
  ).not.toHaveProperty('toolUrl');
});

it('searches authored detail text with explicit summaries and preserves literal snippets and ranking', async () => {
  const description = await publishDraft({
    type: 'project',
    title: '作品条目',
    slug: 'detail-description',
    summary: '显式摘要',
    description: 'DescriptionNeedle Ｎｏｄｅ.js 100% _ <script>literal</script>',
    body: '普通正文',
    projectStatus: 'completed'
  });
  const source = await publishDraft({
    type: 'resource',
    title: '资料条目',
    slug: 'detail-source',
    summary: '显式摘要',
    description: '普通说明',
    sourceName: 'SourceNeedle C++',
    sourceUrl: 'https://example.com/source',
    author: 'AuthorNeedle'
  });
  const unavailable = await publishDraft({
    type: 'tool',
    title: '工具条目',
    slug: 'detail-unavailable',
    summary: '显式摘要',
    description: '普通说明',
    toolStatus: 'maintenance',
    unavailableReason: 'UnavailableNeedle C#'
  });
  const title = await publishDraft({
    type: 'note',
    title: 'DescriptionNeedle',
    slug: 'detail-title',
    body: '普通正文'
  });
  const queries: [string, string, string][] = [
    ['DescriptionNeedle', description, 'DescriptionNeedle'],
    ['SourceNeedle', source, 'SourceNeedle'],
    ['UnavailableNeedle', unavailable, 'UnavailableNeedle'],
    ['AuthorNeedle', source, 'AuthorNeedle'],
    ['Node.js 100% _', description, 'Ｎｏｄｅ.js 100% _'],
    ['C++', source, 'C++'],
    ['C#', unavailable, 'C#']
  ];
  for (const [q, id, original] of queries) {
    const result = await searchPublic(db, { q });
    expect(result.error).toBeNull();
    const item = result.items.find((item) => item.content_id === id);
    expect(item, `detail text missing for ${q}`).toBeDefined();
    expect(item!.snippet).toContain(original);
    expect(item).not.toHaveProperty('search_details');
    expect(item).not.toHaveProperty('__search_details');
  }
  expect((await searchPublic(db, { q: 'DescriptionNeedle' })).items.map((item) => item.content_id)).toEqual([
    title,
    description
  ]);
  expect((await searchPublic(db, { q: 'DescriptionNeedle' })).items[1].snippet).toContain('&lt;script&gt;');
  await repo.saveDraft(source, { sourceName: 'DraftSourceNeedle' }, 1);
  expect((await searchPublic(db, { q: 'DraftSourceNeedle' })).items).toEqual([]);
  const old = (await db.query('SELECT public_version_id FROM content_items WHERE id=$1', [unavailable])).rows[0]
    .public_version_id;
  await publish.withdrawPublication(unavailable, {
    key: randomUUID(),
    expectedPublicVersionId: old,
    expectedScheduleRevision: null
  });
  expect((await searchPublic(db, { q: 'UnavailableNeedle' })).items).toEqual([]);
});

it('finds media by tags retained in unpublished manual and scheduled version payloads', async () => {
  const tag = randomUUID(),
    otherTag = randomUUID();
  await db.query('INSERT INTO tags(id,name) VALUES($1,$2),($3,$4)', [tag, '快照保留标签', otherTag, '当前标签']);
  const cover = randomUUID(),
    scheduled = randomUUID(),
    gallery = randomUUID();
  for (const key of [cover, scheduled, gallery])
    await db.query("INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'历史媒体','image/webp',1,'ready')", [key]);
  const manualId = await repo.createContent('article');
  await repo.saveDraft(manualId, { title: '手动快照', body: '正文', cover, tags: [tag] }, 0);
  const manual = await editor.snapshot(manualId, 1, 'manual');
  await repo.saveDraft(manualId, { cover: '', tags: [otherTag] }, 1);
  const scheduledId = await repo.createContent('article');
  await repo.saveDraft(
    scheduledId,
    { title: '排期快照', slug: 'scheduled-media-tag', body: '媒体引用 ' + scheduled, tags: [tag] },
    0
  );
  const schedule = await publish.createSchedule(scheduledId, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 3_600_000)
  });
  await repo.saveDraft(scheduledId, { body: '最新正文', tags: [otherTag] }, 1);
  const galleryId = await repo.createContent('project');
  await repo.saveDraft(galleryId, { title: '图库快照', body: '正文', gallery: [gallery], tags: [tag] }, 0);
  await editor.snapshot(galleryId, 1, 'manual');
  await repo.saveDraft(galleryId, { gallery: [], tags: [otherTag] }, 1);
  const version = (await db.query('SELECT version_id FROM schedules WHERE id=$1', [schedule.id])).rows[0].version_id;
  expect(
    (await db.query('SELECT version_id FROM version_tags WHERE version_id=ANY($1::uuid[])', [[manual, version]]))
      .rowCount
  ).toBe(0);
  const result = await workspaceList(db, 'media', 1, { tag });
  expect(result.total).toBe(3);
  expect(new Set(result.items.map((item) => item.key))).toEqual(new Set([cover, scheduled, gallery]));
  expect((await workspaceList(db, 'media', 1, { tag, usage: 'cover' })).items.map((item) => item.key)).toEqual([cover]);
  expect(
    new Set((await workspaceList(db, 'media', 1, { tag, usage: 'content' })).items.map((item) => item.key))
  ).toEqual(new Set([scheduled, gallery]));
  expect(
    (await db.query('SELECT version_id FROM version_tags WHERE version_id=ANY($1::uuid[])', [[manual, version]]))
      .rowCount
  ).toBe(0);
});
