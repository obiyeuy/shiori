// Query fragments use aliases p (public_content) and c (content_items).
// Keep publication visibility and list fields consistent across all public readers.
export const currentPublic =
  'public_content p JOIN content_items c ON c.id=p.content_id AND c.public_version_id=p.version_id';
export const publicTagColumns = `COALESCE((SELECT array_agg(t.name ORDER BY t.name) FROM version_tags vt JOIN tags t ON t.id=vt.tag_id AND t.deleted_at IS NULL WHERE vt.version_id=p.version_id),'{}'::text[]) AS tag_names`;
export const publicUpdateColumn = `(SELECT max(created_at) FROM publication_events e WHERE e.content_id=c.id AND e.kind IN ('first','important')) update_at`;
export const publicCardColumns = `
 p.content_id,p.version_id,p.type,p.slug,p.title,p.summary,
 jsonb_strip_nulls(jsonb_build_object(
  'cover',p.payload->'cover',
  'coverUrl',(SELECT v.remote_url FROM media_variants v WHERE v.media_key=CASE WHEN p.payload->>'cover' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN (p.payload->>'cover')::uuid END AND v.variant='display' AND v.public_at IS NOT NULL AND v.provider='lsky'),
  'projectStatus',p.payload->'projectStatus',
  'toolStatus',p.payload->'toolStatus',
  'toolUrl',CASE WHEN p.type='tool' AND p.payload->>'toolStatus'='available' THEN p.payload->'toolUrl' END,
  'sourceUrl',CASE WHEN p.type='resource' THEN p.payload->'sourceUrl' END,
  'demoUrl',CASE WHEN p.type='project' THEN p.payload->'demoUrl' END
 )) AS payload,
 p.published_at,p.rss_id,c.first_published_at,
 GREATEST(1,CEIL((
  char_length(btrim(COALESCE(p.body_text,'')))+
  char_length(regexp_replace(btrim(COALESCE(p.body_text,'')),U&'[\\0001-\\FFFF]','','g'))
 )/350.0))::int AS reading_minutes`;
