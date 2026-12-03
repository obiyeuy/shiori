import type { Pool } from 'pg';
import type { CoverMedia, CoverMediaPage } from '../../editor/media-picker.js';

export type CoverMediaFilter = {
  query?: string;
  mime?: string;
  authorization?: string;
  categories?: string[];
  sort?: string;
  offset?: number;
};
const pageSize = 60;
const selection = `SELECT m.key,m.name,m.mime,m.bytes,v.public_at,v.remote_url AS url,
 (m.key::text=$2 AND $2<>'') AS is_cover,
 EXISTS (SELECT 1 FROM drafts d WHERE d.content_id=$1 AND
  (COALESCE(d.payload->>'body','') LIKE '%'||m.key::text||'%' OR
   EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(d.payload->'gallery','[]'::jsonb)) AS gallery_key(value) WHERE gallery_key.value=m.key::text))) AS is_content,
 m.created_at FROM media m JOIN media_variants v ON v.media_key=m.key AND v.variant='display'
 WHERE m.state='ready' AND m.mime LIKE 'image/%'`;

export async function listCoverMedia(
  db: Pool,
  contentId: string,
  cover: string,
  filter: CoverMediaFilter = {}
): Promise<CoverMediaPage> {
  const query = (filter.query ?? '')
    .trim()
    .slice(0, 200)
    .replace(/[\\%_]/g, '\\$&');
  const offset = filter.offset ?? 0;
  const rows = (
    await db.query(
      `WITH available AS (${selection}) SELECT key,name,mime,bytes,public_at,url,is_cover,is_content FROM available
 WHERE ($3='' OR name ILIKE '%'||$3||'%' OR key::text ILIKE '%'||$3||'%')
 AND ($4='all' OR mime=$4)
 AND ($5='all' OR ($5='authorized' AND public_at IS NOT NULL) OR ($5='pending' AND public_at IS NULL))
 AND (cardinality($6::text[])=0 OR ('cover'=ANY($6::text[]) AND is_cover) OR ('content'=ANY($6::text[]) AND is_content) OR ('uncategorized'=ANY($6::text[]) AND NOT is_cover AND NOT is_content))
 ORDER BY CASE WHEN $7='name' THEN lower(name) END,CASE WHEN $7<>'name' THEN created_at END DESC,key
 LIMIT $8 OFFSET $9`,
      [
        contentId,
        cover,
        query,
        filter.mime ?? 'all',
        filter.authorization ?? 'all',
        filter.categories ?? [],
        filter.sort ?? 'recent',
        pageSize + 1,
        offset
      ]
    )
  ).rows as CoverMedia[];
  const items = rows.slice(0, pageSize);
  let currentCover = cover ? (items.find((item) => item.key === cover) ?? null) : null;
  if (cover && !currentCover)
    currentCover =
      (
        await db.query(
          `WITH available AS (${selection}) SELECT key,name,mime,bytes,public_at,url,is_cover,is_content FROM available WHERE key::text=$2`,
          [contentId, cover]
        )
      ).rows[0] ?? null;
  return { items, hasMore: rows.length > pageSize, nextOffset: offset + items.length, currentCover };
}
