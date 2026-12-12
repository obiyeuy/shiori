import { it, expect, afterAll, beforeEach, vi } from 'vitest';
import { testDatabase } from '../helpers/database.js';
import { fileContentFixture } from '../helpers/file-content.js';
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
let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeEach(async () => {
  fixture = await fileContentFixture();
});

it('uses authored publication dates consistently despite an application clock offset', async () => {
  await fixture.document('articles/coherent-publication-time.md', {
    title: '一致的发布时间',
    date: '2024-01-02T03:04:05Z'
  });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2099-01-01T00:00:00Z'));
  try {
    const detail = await getPublicDetail('article', 'coherent-publication-time', fixture.store);
    expect(detail).toMatchObject({
      first_published_at: '2024-01-02T03:04:05.000Z',
      published_at: '2024-01-02T03:04:05.000Z',
      update_at: null
    });
    expect((await getHomeData(db, fixture.store)).updates[0].first_published_at).toBe('2024-01-02T03:04:05.000Z');
  } finally {
    vi.useRealTimers();
  }
});

it('sends compact cards with real tags and original-case snippets, preserving full detail and reading minutes', async () => {
  const body = 'OriginalCase Needle ' + '😀'.repeat(3500);
  const attributes = { title: '长文标题', summary: '短摘要', tags: ['长文标签'] };
  await fixture.document('articles/long-card.md', attributes, body);
  const home = await getHomeData(db, fixture.store),
    listing = await getPublicListing('article', 1, [], fixture.store),
    collection = await publicCollection('tag', '长文标签', 1, fixture.store),
    search = await searchPublic({ q: 'needle' }, fixture.store),
    updates = await getPublicUpdates(1, fixture.store);
  for (const card of [home.updates[0], listing.items[0], collection!.items[0], search.items[0], updates.items[0]]) {
    expect(card.tag_names).toEqual(['长文标签']);
    expect(card.reading_minutes).toBe(readingMinutes(body));
    for (const field of ['body_text', 'rendered_html', 'search_body', '__reading_body'])
      expect(card).not.toHaveProperty(field);
    expect(card.payload).not.toHaveProperty('body');
    expect(JSON.stringify(card).length).toBeLessThan(2500);
  }
  expect(search.error).toBeNull();
  expect(search.items[0].snippet.replaceAll(/<\/?mark>/g, '')).toContain('OriginalCase Needle');
  const detail = await getPublicDetail('article', 'long-card', fixture.store);
  expect(detail).toHaveProperty('rendered_html');
  expect(detail).toHaveProperty('payload.body', '\n' + body + '\n');
  for (const field of ['search_title', 'search_summary', 'search_body', 'search_details'])
    expect(detail).not.toHaveProperty(field);
  await fixture.document('articles/long-card.md', { ...attributes, updated: '2026-02-01' }, body + ' 更新');
  await fixture.store.forceReload();
  const updated = await getPublicDetail('article', 'long-card', fixture.store);
  expect(updated).toMatchObject({
    first_published_at: '2026-01-01T00:00:00.000Z',
    update_at: '2026-02-01T00:00:00.000Z'
  });
  expect(updated && 'version_id' in updated && updated.version_id).not.toBe(
    detail && 'version_id' in detail && detail.version_id
  );
});
