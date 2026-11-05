import type { Pool } from 'pg';
export type MediaUsage = 'all' | 'cover' | 'content' | 'unused';
export type MediaFilter = {
  q?: string;
  usage?: MediaUsage;
  tag?: string;
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
};

export async function workspaceList(pool: Pool, kind: 'media' | 'schedules', page = 1, filter: MediaFilter = {}) {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) throw new Error('无效页码');
  const offset = (page - 1) * 20;
  if (kind === 'media') {
    const { rows } = await pool.query(
      `
   WITH snapshots AS MATERIALIZED (
    SELECT payload FROM drafts UNION ALL SELECT payload FROM versions
   ), media_uses AS (
    SELECT payload->>'cover' media_key,true is_cover,false is_content,COALESCE(payload->'tags' ? $2::text,false) has_tag FROM snapshots
    UNION ALL
    SELECT found.key,false,true,COALESCE(payload->'tags' ? $2::text,false)
     FROM snapshots CROSS JOIN LATERAL regexp_matches(COALESCE(payload->>'body',''),'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}','g') matched(value)
     CROSS JOIN LATERAL (SELECT matched.value[1] key) found
    UNION ALL
    SELECT gallery.key,false,true,COALESCE(payload->'tags' ? $2::text,false)
     FROM snapshots CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(payload->'gallery')='array' THEN payload->'gallery' ELSE '[]'::jsonb END) gallery(key)
   ), usage AS (
    SELECT media_key,bool_or(is_cover) is_cover,bool_or(is_content) is_content,bool_or(has_tag) has_tag FROM media_uses WHERE media_key IS NOT NULL GROUP BY media_key
   ), media_rows AS (
    SELECT m.*,v.public_at,COALESCE(u.is_cover,false) is_cover,COALESCE(u.is_content,false) is_content,COALESCE(u.has_tag,false) has_tag
     FROM media m LEFT JOIN media_variants v ON v.media_key=m.key AND v.variant='display' LEFT JOIN usage u ON u.media_key=m.key::text WHERE m.mime LIKE 'image/%' AND ($8::text='' OR strpos(lower(m.name),lower($8))>0)
   )
   SELECT
     (SELECT count(*) FROM media_rows WHERE ($1::text='all' OR ($1='cover' AND is_cover) OR ($1='content' AND is_content) OR ($1='unused' AND NOT is_cover AND NOT is_content)) AND ($2::uuid IS NULL OR has_tag) AND ($3::int IS NULL OR width >= $3) AND ($4::int IS NULL OR width <= $4) AND ($5::int IS NULL OR height >= $5) AND ($6::int IS NULL OR height <= $6)) total,
     COALESCE((SELECT json_agg(items) FROM (
       SELECT * FROM media_rows
       WHERE ($1::text='all' OR ($1='cover' AND is_cover) OR ($1='content' AND is_content) OR ($1='unused' AND NOT is_cover AND NOT is_content))
         AND ($2::uuid IS NULL OR has_tag) AND ($3::int IS NULL OR width >= $3) AND ($4::int IS NULL OR width <= $4) AND ($5::int IS NULL OR height >= $5) AND ($6::int IS NULL OR height <= $6)
       ORDER BY created_at DESC,key LIMIT 20 OFFSET $7
     ) items),'[]') items`,
      [
        filter.usage ?? 'all',
        filter.tag ?? null,
        filter.minWidth ?? null,
        filter.maxWidth ?? null,
        filter.minHeight ?? null,
        filter.maxHeight ?? null,
        offset,
        filter.q ?? ''
      ]
    );
    return {
      page,
      total: Number(rows[0].total),
      items: rows[0].items as Record<string, string | number | null>[],
      filter: {
        q: filter.q ?? '',
        usage: filter.usage ?? 'all',
        tag: filter.tag ?? '',
        minWidth: filter.minWidth ?? '',
        maxWidth: filter.maxWidth ?? '',
        minHeight: filter.minHeight ?? '',
        maxHeight: filter.maxHeight ?? ''
      }
    };
  }
  const { rows } = await pool.query(
    "SELECT (SELECT count(*) FROM schedules) total,COALESCE((SELECT json_agg(items) FROM (SELECT * FROM schedules ORDER BY CASE status WHEN 'failed' THEN 0 WHEN 'retrying' THEN 1 ELSE 2 END,run_at,id LIMIT 20 OFFSET $1) items),'[]') items",
    [offset]
  );
  return { page, total: Number(rows[0].total), items: rows[0].items as Record<string, string | number | null>[] };
}
