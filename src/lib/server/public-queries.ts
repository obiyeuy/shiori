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
import { decoratePublicMedia } from './media/presentation.js';
import { publicCardColumns, publicTagColumns as tagNames, publicUpdateColumn, currentPublic } from './public-card.js';
const publicDetailColumns =
  'p.content_id,p.version_id,p.type,p.slug,p.title,p.summary,p.body_text,p.rendered_html,p.payload,p.published_at,p.rss_id';
export { currentPublic } from './public-card.js';
export type { PublicNavigationItem, PublicDetailNavigation } from '../content/public.js';
export function validatePage(page: number) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new Error('无效页码');
  return page;
}
export async function getHomeData(pool: Pool) {
  const results = await Promise.all([
    pool.query<PublicCard>(
      `SELECT ${publicCardColumns},${tagNames},${publicUpdateColumn} FROM ${currentPublic} WHERE p.type IN ('article','note','moment') ORDER BY update_at DESC NULLS LAST,c.first_published_at DESC,c.id LIMIT 6`
    ),
    pool.query<PublicCard>(
      `SELECT ${publicCardColumns},${tagNames} FROM ${currentPublic} JOIN site_settings s ON s.key='home-projects' JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.value)='array' THEN s.value ELSE '[]'::jsonb END) WITH ORDINALITY AS selected(id,position) ON selected.id=c.id::text WHERE p.type='project' ORDER BY selected.position LIMIT 3`
    ),
    pool.query<PublicCard>(
      `SELECT ${publicCardColumns},${tagNames} FROM ${currentPublic} WHERE p.type='tool' ORDER BY c.first_published_at DESC,c.id LIMIT 3`
    ),
    pool.query<PublicCard>(
      `SELECT ${publicCardColumns},${tagNames} FROM ${currentPublic} JOIN site_settings s ON s.key='featured-content' JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.value)='array' THEN s.value ELSE '[]'::jsonb END) WITH ORDINALITY AS featured(id,position) ON featured.id=c.id::text WHERE p.type IN ('article','note') ORDER BY featured.position LIMIT 3`
    )
  ]);
  return { updates: results[0].rows, projects: results[1].rows, tools: results[2].rows, featured: results[3].rows };
}
export async function getPublicListing(pool: Pool, type: string, page = 1, tagIds: string[] = []) {
  validatePage(page);
  if (!Object.hasOwn(publicPaths, type)) throw new Error('无效内容类型');
  tagIds = [...new Set(tagIds)];
  if (tagIds.length > 100 || tagIds.some((t) => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(t)))
    throw new Error('无效标签');
  if (
    tagIds.length &&
    (await pool.query('SELECT id FROM tags WHERE deleted_at IS NULL AND id=ANY($1::uuid[])', [tagIds])).rowCount !==
      tagIds.length
  )
    throw new Error('无效标签');
  const { rows } = await pool.query(
    `WITH matching AS MATERIALIZED (
  SELECT c.id,c.first_published_at FROM ${currentPublic} WHERE p.type=$1 AND (cardinality($2::uuid[])=0 OR EXISTS(SELECT 1 FROM version_tags vt WHERE vt.version_id=p.version_id AND vt.tag_id=ANY($2)))
 ), page_rows AS MATERIALIZED (SELECT id FROM matching ORDER BY first_published_at DESC,id LIMIT 20 OFFSET $3)
 SELECT (SELECT count(*) FROM matching) total,COALESCE((SELECT json_agg(list) FROM (
  SELECT ${publicCardColumns},${tagNames} FROM ${currentPublic} JOIN page_rows selected ON selected.id=c.id ORDER BY c.first_published_at DESC,c.id
 ) list),'[]') items`,
    [type, tagIds, (page - 1) * 20]
  );
  return { items: rows[0].items as PublicCard[], total: Number(rows[0].total), page };
}
export async function getPublicDetail(
  pool: Pool,
  type: PublicType,
  slug: string
): Promise<PublicRow | { redirect: string } | null> {
  const r = await pool.query<PublicRow>(
    `SELECT ${publicDetailColumns},c.first_published_at,${tagNames},COALESCE((SELECT max(created_at) FROM publication_events e WHERE e.content_id=c.id AND e.kind='important'),c.first_published_at) update_at FROM ${currentPublic} WHERE p.type=$1 AND p.slug=$2`,
    [type, slug]
  );
  if (r.rowCount) return decoratePublicMedia(pool, r.rows[0]);
  const alias = await pool.query(
    `SELECT p.slug FROM url_aliases a JOIN content_items c ON c.id=a.content_id JOIN public_content p ON p.content_id=c.id AND p.version_id=c.public_version_id WHERE a.type=$1 AND a.slug=$2`,
    [type, slug]
  );
  return alias.rowCount ? { redirect: publicHref(type, alias.rows[0].slug) } : null;
}
export async function publicTags(pool: Pool) {
  return (
    await pool.query<{ id: string; name: string; count: string }>(
      `SELECT t.id,t.name,count(*) FROM tags t JOIN version_tags vt ON vt.tag_id=t.id JOIN public_content p ON p.version_id=vt.version_id JOIN content_items c ON c.id=p.content_id AND c.public_version_id=p.version_id WHERE t.deleted_at IS NULL GROUP BY t.id ORDER BY t.name`
    )
  ).rows;
}
export async function publicSeries(pool: Pool, kind: 'series' | 'collection' = 'series') {
  return (
    await pool.query<{
      id: string;
      name: string;
      description: string;
      cover: string | null;
      sort_order: string;
      count: string;
    }>(
      `SELECT s.id,s.name,s.description,s.cover,s.sort_order,count(*) FROM series s JOIN series_members m ON m.series_id=s.id JOIN content_items c ON c.id=m.content_id JOIN public_content p ON p.content_id=c.id AND p.version_id=c.public_version_id WHERE s.status='public' AND s.kind=$1 GROUP BY s.id ORDER BY s.name`,
      [kind]
    )
  ).rows;
}
export async function publicCollection(pool: Pool, kind: 'tag' | 'series' | 'collection', id: string, page = 1) {
  validatePage(page);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  const collection = (await (kind === 'tag' ? publicTags(pool) : publicSeries(pool, kind))).find((t) => t.id === id);
  if (!collection) return null;
  const join =
    kind === 'tag'
      ? 'JOIN version_tags m ON m.version_id=p.version_id WHERE m.tag_id=$1'
      : 'JOIN series_members m ON m.content_id=c.id WHERE m.series_id=$1';
  const order =
    kind === 'tag' || (kind === 'collection' && 'sort_order' in collection && collection.sort_order === 'newest')
      ? 'c.first_published_at DESC,c.id'
      : 'm.position,c.id';
  const rows = await pool.query<PublicCard>(
    `SELECT ${publicCardColumns},${tagNames} FROM ${currentPublic} ${join} ORDER BY ${order} LIMIT 20 OFFSET $2`,
    [id, (page - 1) * 20]
  );
  return {
    name: collection.name,
    description: 'description' in collection ? String(collection.description) : '',
    cover: 'cover' in collection ? (collection.cover as string | null) : null,
    items: rows.rows,
    page,
    total: Number(collection.count)
  };
}
export async function publicDetailNavigation(
  pool: Pool,
  id: string,
  type: PublicType,
  seriesId?: string | null
): Promise<PublicDetailNavigation> {
  const neighbors = async (join: string, where: string, order: string, params: unknown[]) => {
    const { rows } = await pool.query(
      `WITH ordered AS (SELECT p.content_id,count(*) OVER() total,lag(jsonb_build_object('content_id',p.content_id,'type',p.type,'slug',p.slug,'title',p.title,'summary',p.summary)) OVER(ORDER BY ${order}) previous,lead(jsonb_build_object('content_id',p.content_id,'type',p.type,'slug',p.slug,'title',p.title,'summary',p.summary)) OVER(ORDER BY ${order}) next FROM ${currentPublic} ${join} WHERE ${where}) SELECT * FROM ordered WHERE content_id=$1`,
      [id, ...params]
    );
    return rows[0] as
      { total: string; previous: PublicNavigationItem | null; next: PublicNavigationItem | null } | undefined;
  };
  // Memberships, same-type neighbours and related items are independent: run them together.
  // Only the series neighbours depend on the membership result.
  const [membershipRows, sameType, relatedRows] = await Promise.all([
    pool.query<{ id: string; name: string; kind: 'series' | 'collection' }>(
      `SELECT s.id,s.name,s.kind FROM series_members m JOIN series s ON s.id=m.series_id WHERE m.content_id=$1 AND s.status='public' ORDER BY s.name`,
      [id]
    ),
    neighbors('', 'p.type=$2', 'c.first_published_at DESC,c.id', [type]),
    pool.query<PublicNavigationItem>(
      `SELECT p.content_id,p.type,p.slug,p.title,p.summary FROM ${currentPublic} JOIN version_tags vt ON vt.version_id=p.version_id WHERE p.content_id<>$1 AND vt.tag_id IN (SELECT own.tag_id FROM version_tags own JOIN content_items ci ON ci.public_version_id=own.version_id WHERE ci.id=$1) GROUP BY p.content_id,c.first_published_at ORDER BY count(*) DESC,c.first_published_at DESC,p.content_id LIMIT 3`,
      [id]
    )
  ]);
  const memberships = membershipRows.rows;
  const related = relatedRows.rows;
  const membership = memberships.find((s) => s.kind === 'series' && s.id === seriesId);
  const seriesNeighbors = membership
    ? await neighbors('JOIN series_members m ON m.content_id=c.id', 'm.series_id=$2', 'm.position,c.id', [
        membership.id
      ])
    : undefined;
  const excluded = new Set([id, seriesNeighbors?.previous?.content_id, seriesNeighbors?.next?.content_id]);
  const previous = sameType?.previous && !excluded.has(sameType.previous.content_id) ? sameType.previous : null;
  const next = sameType?.next && !excluded.has(sameType.next.content_id) ? sameType.next : null;
  return {
    memberships,
    series:
      membership && seriesNeighbors
        ? {
            id: membership.id,
            name: membership.name,
            total: Number(seriesNeighbors.total),
            previous: seriesNeighbors.previous,
            next: seriesNeighbors.next
          }
        : null,
    previous,
    next,
    related
  };
}

export async function getPublicUpdates(pool: Pool, page = 1) {
  validatePage(page);
  const { rows } = await pool.query<{ total: string; items: PublicCard[] }>(
    `
  WITH update_events AS (
   SELECT content_id,max(created_at) update_at FROM publication_events WHERE kind IN ('first','important') GROUP BY content_id
  ), matching AS MATERIALIZED (
   SELECT c.id,e.update_at FROM ${currentPublic} LEFT JOIN update_events e ON e.content_id=c.id WHERE p.type IN ('article','note','moment')
  ), page_rows AS MATERIALIZED (SELECT id,update_at FROM matching ORDER BY update_at DESC NULLS LAST,id LIMIT 20 OFFSET $1)
  SELECT (SELECT count(*) FROM matching) total,
   COALESCE((SELECT json_agg(list) FROM (
    SELECT ${publicCardColumns},${tagNames},selected.update_at FROM ${currentPublic} JOIN page_rows selected ON selected.id=c.id ORDER BY selected.update_at DESC NULLS LAST,c.id
   ) list),'[]') items`,
    [(page - 1) * 20]
  );
  return { page, total: Number(rows[0].total), items: rows[0].items };
}
