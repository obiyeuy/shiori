import type { Pool } from 'pg';
import {
  publicPaths,
  publicHref,
  type PublicType,
  type PublicRow,
  type PublicCard,
  type PublicNavigationItem,
  type PublicDetailNavigation
} from '../content/public.js';
import { getContentStore, type ContentStore, type ContentDocument, type ContentSnapshot } from './content/store.js';
export type { PublicNavigationItem, PublicDetailNavigation } from '../content/public.js';
// Retained for legacy server modules until their consumers migrate.
export { currentPublic } from './public-card.js';
export type PublicPage = { items: PublicCard[]; total: number; page: number };
export type PublicSeriesItem = {
  id: string;
  name: string;
  description: string;
  cover: string | null;
  sort_order: string;
  count: number;
};
export function validatePage(page: number): number {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new Error('无效页码');
  return page;
}
export function publicCard(row: PublicRow): PublicCard {
  const { body_text, rendered_html: _html, ...card } = row;
  const payload: Record<string, unknown> = {};
  for (const field of ['cover', 'coverUrl', 'coverWidth', 'coverHeight', 'projectStatus', 'toolStatus', 'description'])
    if (row.payload[field] !== undefined) payload[field] = row.payload[field];
  if (row.type === 'tool' && row.payload.toolStatus === 'available') payload.toolUrl = row.payload.toolUrl;
  if (row.type === 'resource') payload.sourceUrl = row.payload.sourceUrl;
  if (row.type === 'project') {
    payload.demoUrl = row.payload.demoUrl;
    payload.codeUrl = row.payload.codeUrl;
  }
  return { ...card, payload, reading_minutes: row.reading_minutes ?? Math.max(1, Math.ceil(body_text.length / 350)) };
}
function paginate(documents: readonly ContentDocument[], page: number): PublicPage {
  validatePage(page);
  return {
    items: documents.slice((page - 1) * 20, page * 20).map((doc) => publicCard(doc.row)),
    total: documents.length,
    page
  };
}
export async function getHomeData(
  pool: Pool,
  store: ContentStore = getContentStore()
): Promise<{
  updates: PublicCard[];
  projects: PublicCard[];
  tools: PublicCard[];
  featured: PublicCard[];
}> {
  const [snapshot, settings] = await Promise.all([
    store.getSnapshot(),
    pool.query<{ key: string; value: unknown }>(
      "SELECT key,value FROM site_settings WHERE key IN ('featured-content','home-projects')"
    )
  ]);
  const selected = (key: string, types: PublicType[]) => {
    const value = settings.rows.find((row) => row.key === key)?.value;
    const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
    return [...new Set(ids)]
      .flatMap((id) => {
        const doc = snapshot.documents.find(
          (doc) => (doc.key === id || doc.row.content_id === id) && types.includes(doc.row.type)
        );
        return doc ? [publicCard(doc.row)] : [];
      })
      .slice(0, 3);
  };
  return {
    updates: updates(snapshot)
      .slice(0, 6)
      .map((doc) => publicCard(doc.row)),
    projects: selected('home-projects', ['project']),
    tools: snapshot.documents
      .filter((doc) => doc.row.type === 'tool')
      .slice(0, 3)
      .map((doc) => publicCard(doc.row)),
    featured: selected('featured-content', ['article', 'note'])
  };
}
export async function getPublicListing(
  type: string,
  page = 1,
  tags: string[] = [],
  store: ContentStore = getContentStore()
): Promise<PublicPage> {
  if (!Object.hasOwn(publicPaths, type)) throw new Error('无效内容类型');
  validateTags(tags);
  return paginate(
    (await store.getSnapshot()).documents.filter(
      (doc) => doc.row.type === type && (!tags.length || tags.some((tag) => doc.row.tag_names?.includes(tag)))
    ),
    page
  );
}
export function validateTags(tags: string[]): void {
  if (tags.length > 100 || tags.some((tag) => typeof tag !== 'string' || !tag.trim() || tag.length > 200))
    throw new Error('无效标签');
}
export async function getPublicDetail(
  type: PublicType,
  slug: string,
  store: ContentStore = getContentStore()
): Promise<PublicRow | { redirect: string } | null> {
  const snapshot = await store.getSnapshot();
  const row = snapshot.documents.find((doc) => doc.row.type === type && doc.row.slug === slug)?.row;
  if (row) return row;
  const alias = snapshot.aliases[`${type}:${slug}`];
  return alias ? { redirect: publicHref(type, alias) } : null;
}
export async function publicTags(
  store: ContentStore = getContentStore()
): Promise<{ id: string; name: string; count: number }[]> {
  return (await store.getSnapshot()).tags.map(({ id, name, count }) => ({ id, name, count }));
}
export async function publicSeries(
  kind: 'series' | 'collection' = 'series',
  store: ContentStore = getContentStore()
): Promise<PublicSeriesItem[]> {
  const snapshot = await store.getSnapshot();
  return (kind === 'series' ? snapshot.series : snapshot.collections).map((group) => ({
    id: group.id,
    name: group.name,
    count: group.count,
    description: '',
    sort_order: kind === 'series' ? 'manual' : 'newest',
    cover:
      (snapshot.documents.find((doc) => doc.key === group.keys[0])?.row.payload.coverUrl as string | undefined) ?? null
  }));
}
export type PublicCollectionPage = PublicPage & { name: string; description: string; cover: string | null };
export async function publicCollection(
  kind: 'tag' | 'series' | 'collection',
  id: string,
  page = 1,
  store: ContentStore = getContentStore()
): Promise<PublicCollectionPage | null> {
  validatePage(page);
  const snapshot = await store.getSnapshot();
  const groups = kind === 'tag' ? snapshot.tags : kind === 'series' ? snapshot.series : snapshot.collections;
  const group = groups.find((group) => group.id === id);
  if (!group) return null;
  const docs = group.keys.flatMap((key) => {
    const doc = snapshot.documents.find((doc) => doc.key === key);
    return doc ? [doc] : [];
  });
  return {
    ...paginate(docs, page),
    name: group.name,
    description: '',
    cover: (docs[0]?.row.payload.coverUrl as string | undefined) ?? null
  };
}
const navigationItem = (doc: ContentDocument): PublicNavigationItem => ({
  content_id: doc.row.content_id,
  type: doc.row.type,
  slug: doc.row.slug,
  title: doc.row.title,
  summary: doc.row.summary
});
function neighbors(docs: readonly ContentDocument[], current: ContentDocument) {
  const index = docs.indexOf(current);
  return {
    previous: index > 0 ? navigationItem(docs[index - 1]) : null,
    next: index !== -1 && index + 1 < docs.length ? navigationItem(docs[index + 1]) : null
  };
}
export async function publicDetailNavigation(
  contentId: string,
  type: PublicType,
  seriesId?: string | null,
  store: ContentStore = getContentStore()
): Promise<PublicDetailNavigation> {
  const snapshot = await store.getSnapshot();
  const doc = snapshot.documents.find(
    (doc) => doc.row.type === type && (doc.key === contentId || doc.row.content_id === contentId)
  );
  if (!doc) return { memberships: [], series: null, previous: null, next: null, related: [] };
  const memberships = [
    ...snapshot.series
      .filter((group) => group.keys.includes(doc.key))
      .map(({ id, name }) => ({ id, name, kind: 'series' as const })),
    ...snapshot.collections
      .filter((group) => group.keys.includes(doc.key))
      .map(({ id, name }) => ({ id, name, kind: 'collection' as const }))
  ];
  const group = snapshot.series.find(
    (group) => group.keys.includes(doc.key) && group.id === (seriesId ?? doc.frontmatter.series)
  );
  const seriesDocs =
    group?.keys.flatMap((key) => {
      const member = snapshot.documents.find((doc) => doc.key === key);
      return member ? [member] : [];
    }) ?? [];
  const series = group
    ? { id: group.id, name: group.name, total: seriesDocs.length, ...neighbors(seriesDocs, doc) }
    : null;
  const sameType = neighbors(
    snapshot.documents.filter((item) => item.row.type === type),
    doc
  );
  const excluded = new Set([doc.row.content_id, series?.previous?.content_id, series?.next?.content_id]);
  const explicit = doc.frontmatter.related.flatMap((reference) => {
    const match = snapshot.documents.find(
      (item) =>
        item.key === reference ||
        item.row.content_id === reference ||
        (item.row.type === type && item.row.slug === reference)
    );
    return match && match !== doc ? [match] : [];
  });
  const scored = snapshot.documents
    .filter((item) => item !== doc)
    .map((item) => ({ item, score: item.row.tag_names?.filter((tag) => doc.row.tag_names?.includes(tag)).length ?? 0 }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  const related = [...new Set([...explicit, ...scored.map(({ item }) => item)])].slice(0, 3).map(navigationItem);
  return {
    memberships,
    series,
    previous: sameType.previous && !excluded.has(sameType.previous.content_id) ? sameType.previous : null,
    next: sameType.next && !excluded.has(sameType.next.content_id) ? sameType.next : null,
    related
  };
}
function updates(snapshot: ContentSnapshot): ContentDocument[] {
  return snapshot.documents
    .filter((doc) => ['article', 'note', 'moment'].includes(doc.row.type))
    .sort(
      (a, b) =>
        +new Date(b.row.update_at ?? b.row.first_published_at) -
          +new Date(a.row.update_at ?? a.row.first_published_at) || a.key.localeCompare(b.key)
    );
}
export async function getPublicUpdates(page = 1, store: ContentStore = getContentStore()): Promise<PublicPage> {
  return paginate(updates(await store.getSnapshot()), page);
}
export async function listPublicContentChoices(
  store: ContentStore = getContentStore()
): Promise<{ id: string; type: PublicType; title: string }[]> {
  return (await store.getSnapshot()).documents.map((doc) => ({
    id: doc.key,
    type: doc.row.type,
    title: doc.row.title || doc.row.summary
  }));
}
