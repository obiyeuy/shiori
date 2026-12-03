import { error } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { ClippingService } from '$lib/server/clippings/service';
import { renderClippingReading, type SavedCopy } from '$lib/server/clippings/reading';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const db = getDb();
  let result;
  try {
    result = await new ClippingService(db).get(event.params.id, event.url.searchParams.get('version'));
  } catch {
    throw error(404, '收藏或版本不存在');
  }
  const copies = (
    await db.query(`SELECT c.id,c.canonical_url,COALESCE(v.manifest->'posts','[]'::jsonb) posts FROM clippings c
    JOIN clipping_versions v ON v.id=c.current_version_id`)
  ).rows as SavedCopy[];
  const urls = result.version?.manifest.images.map((image) => image.url).filter((url): url is string => !!url) ?? [];
  const sizes = urls.length
    ? (
        await db.query(
          `SELECT v.remote_url,m.width,m.height FROM media_variants v
    JOIN media m ON m.key=v.media_key WHERE v.remote_url=ANY($1::text[]) AND m.width>0 AND m.height>0`,
          [urls]
        )
      ).rows
    : [];
  const dimensions = Object.fromEntries(
    sizes.map((size) => [size.remote_url, { width: size.width, height: size.height }])
  );
  const sections = result.version
    ? await renderClippingReading(result.version, result.clipping, copies, dimensions)
    : [];
  const version = result.version
    ? { id: result.version.id, created_at: result.version.created_at, manifest: result.version.manifest }
    : null;
  return {
    clipping: result.clipping,
    version,
    sections,
    related: result.related,
    clippingContext: {
      posts: sections.map((p) => ({ number: p.number, name: p.name || p.author })),
      related: result.related
    }
  };
};
