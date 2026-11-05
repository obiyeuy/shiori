import { it, expect, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
import {
  getHomeData,
  getPublicListing,
  getPublicDetail,
  publicCollection,
  getPublicUpdates
} from '../../src/lib/server/public-queries.js';
import { searchPublic } from '../../src/lib/server/search/query.js';
import { readingMinutes } from '../../src/lib/content/public.js';
const db = await testDatabase();
afterAll(() => db.end());
const repo = new ContentRepository(db);
const pub = new PublicationService(db);
it('uses one database timestamp for publication and its event despite an application clock offset', async () => {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '一致的发布时间', slug: 'coherent-publication-time', body: '正文' }, 0);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2099-01-01T00:00:00Z'));
  try {
    await pub.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  } finally {
    vi.useRealTimers();
  }
  const row = (
    await db.query(
      'SELECT c.first_published_at=p.published_at AND p.published_at=e.created_at AS consistent,p.published_at<clock_timestamp() AS from_database FROM content_items c JOIN public_content p ON p.content_id=c.id JOIN publication_events e ON e.content_id=c.id WHERE c.id=$1',
      [id]
    )
  ).rows[0];
  expect(row).toEqual({ consistent: true, from_database: true });
});
it('sends compact cards with real tags and original-case snippets, preserving full detail and reading minutes', async () => {
  const id = await repo.createContent('article'),
    tag = randomUUID();
  await db.query('INSERT INTO tags(id,name) VALUES($1,$2)', [tag, '长文标签']);
  const body = 'OriginalCase Needle ' + '😀'.repeat(3500);
  await repo.saveDraft(id, { title: '长文标题', summary: '短摘要', slug: 'long-card', body, tags: [tag] }, 0);
  await pub.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  const home = await getHomeData(db),
    listing = await getPublicListing(db, 'article'),
    collection = await publicCollection(db, 'tag', tag),
    search = await searchPublic(db, { q: 'needle' }),
    updates = await getPublicUpdates(db);
  for (const card of [home.updates[0], listing.items[0], collection!.items[0], search.items[0], updates.items[0]]) {
    expect(card.tag_names).toEqual(['长文标签']);
    expect(card.reading_minutes).toBe(readingMinutes(body));
    expect(card).not.toHaveProperty('body_text');
    expect(card).not.toHaveProperty('rendered_html');
    expect(card).not.toHaveProperty('search_body');
    expect(card).not.toHaveProperty('__reading_body');
    expect(card.payload).not.toHaveProperty('body');
    expect(JSON.stringify(card).length).toBeLessThan(2500);
  }
  expect(search.error).toBeNull();
  expect(search.items[0].snippet).toContain('OriginalCase Needle');
  const detail = await getPublicDetail(db, 'article', 'long-card');
  expect(detail).toHaveProperty('rendered_html');
  expect(detail).toHaveProperty('payload.body', body);
  if (detail && 'first_published_at' in detail)
    expect(new Date(detail.update_at!).getTime()).toBe(new Date(detail.first_published_at).getTime());
  for (const field of ['search_title', 'search_summary', 'search_body', 'search_details'])
    expect(detail).not.toHaveProperty(field);
  await repo.saveDraft(id, { body: body + ' 更新' }, 1);
  await pub.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: null, important: true });
  const updated = await getPublicDetail(db, 'article', 'long-card');
  expect(updated && 'update_at' in updated && new Date(updated.update_at!).getTime()).toBeGreaterThan(
    new Date(detail && 'first_published_at' in detail ? detail.first_published_at : 0).getTime()
  );
});
