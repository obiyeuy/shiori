import type { Pool } from 'pg';
import { realpath, stat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import sharp from 'sharp';
import type { PublicRow } from '../../content/public.js';

const keyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const imageTag = /<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
function attribute(tag: string, name: string) {
  // Consume complete attribute values so attribute-like text inside alt stays untouched.
  for (const match of tag.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g))
    if (match[1].toLowerCase() === name) return match;
  return null;
}
function attr(tag: string, name: string) {
  const match = attribute(tag, name);
  return match ? (match[2] ?? match[3] ?? match[4] ?? '') : null;
}
function put(tag: string, name: string, value: string) {
  const match = attribute(tag, name);
  return match
    ? tag.slice(0, match.index) + ` ${name}="${value}"` + tag.slice(match.index! + match[0].length)
    : tag.replace(/\s*\/>$|>$/, (end) => ` ${name}="${value}"${end}`);
}
type Dimensions = { width: number; height: number };
const dimensionCache = new Map<string, Dimensions>();

/** Decorate controlled public images after publication, including HTML stored before this optimization. */
export async function decoratePublicMedia(pool: Pool, item: PublicRow, mediaRoot?: string): Promise<PublicRow> {
  const keys = new Set<string>();
  const cover =
    typeof item.payload.cover === 'string' && keyPattern.test(item.payload.cover) ? item.payload.cover : null;
  if (cover) keys.add(cover);
  const tags = item.rendered_html.match(imageTag) ?? [];
  for (const tag of tags) {
    const src = attr(tag, 'src') ?? '';
    const match = /^\/media\/public\/([0-9a-f-]{36})(?:\?variant=(display|original))?$/.exec(src);
    if (match && keyPattern.test(match[1])) keys.add(match[1]);
  }
  if (!keys.size) return item;
  const rows = (
    await pool.query(
      `SELECT v.media_key,v.variant,v.file_key,v.mime,v.bytes FROM media_variants v WHERE v.media_key=ANY($1::uuid[]) AND v.public_at IS NOT NULL`,
      [[...keys]]
    )
  ).rows as Array<{
    media_key: string;
    variant: 'display' | 'original';
    file_key: string;
    mime: string;
    bytes: number | string;
  }>;
  const dimensions: Record<string, Dimensions> = {};
  const variants: Record<string, Dimensions> = {};
  const root = mediaRoot ? await realpath(mediaRoot).catch(() => null) : null;
  for (const row of rows) {
    if (!root || !row.mime.startsWith('image/')) continue;
    try {
      const path = await realpath(join(root, row.file_key));
      if (!path.startsWith(root + sep)) continue;
      const file = await stat(path);
      if (!file.isFile() || file.size !== Number(row.bytes)) continue;
      const cacheKey = `${path}:${file.size}:${file.mtimeMs}`;
      let size = dimensionCache.get(cacheKey);
      if (!size) {
        const meta = await sharp(path, { limitInputPixels: 40_000_000, animated: true }).metadata();
        let width = Number(meta.width),
          height = Number(meta.pageHeight ?? meta.height);
        if (meta.orientation && meta.orientation >= 5) [width, height] = [height, width];
        if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) continue;
        size = { width, height };
        if (dimensionCache.size >= 512) dimensionCache.delete(dimensionCache.keys().next().value!);
        dimensionCache.set(cacheKey, size);
      }
      variants[`${row.media_key}/${row.variant}`] = size;
      if (row.variant === 'display') dimensions[row.media_key] = size;
    } catch {
      /* Missing or corrupt media must not prevent reading the article. */
    }
  }
  const html = item.rendered_html.replace(imageTag, (tag) => {
    const src = attr(tag, 'src') ?? '';
    const match = /^\/media\/public\/([0-9a-f-]{36})(?:\?variant=(display|original))?$/.exec(src);
    if (!match) return tag;
    let output = put(put(tag, 'loading', 'lazy'), 'decoding', 'async');
    const size = variants[`${match[1]}/${match[2] ?? 'display'}`];
    if (size) {
      output = put(put(output, 'width', String(size.width)), 'height', String(size.height));
    }
    return output;
  });
  return { ...item, rendered_html: html, media_dimensions: dimensions };
}
