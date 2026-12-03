import type { Pool } from 'pg';
import type { PublicRow } from '../../content/public.js';
const imageTag = /<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
function attribute(tag: string, name: string) {
  for (const match of tag.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g))
    if (match[1].toLowerCase() === name) return match;
  return null;
}
function put(tag: string, name: string, value: string) {
  const match = attribute(tag, name);
  const safe = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
  return match
    ? tag.slice(0, match.index) + ` ${name}="${safe}"` + tag.slice(match.index! + match[0].length)
    : tag.replace(/\s*\/>$|>$/, (end) => ` ${name}="${safe}"${end}`);
}
export async function decoratePublicMedia(pool: Pool, item: PublicRow, _legacyRoot?: string): Promise<PublicRow> {
  const keys = new Set<string>();
  const cover = typeof item.payload.cover === 'string' ? item.payload.cover : null;
  if (cover) keys.add(cover);
  for (const match of item.rendered_html.matchAll(/\/media\/public\/([0-9a-f-]{36})/g)) keys.add(match[1]);
  if (!keys.size) return item;
  const rows = (
    await pool.query(
      `SELECT v.media_key,v.variant,v.remote_url,m.width,m.height FROM media_variants v JOIN media m ON m.key=v.media_key WHERE v.media_key=ANY($1::uuid[]) AND v.public_at IS NOT NULL AND v.provider='lsky'`,
      [[...keys]]
    )
  ).rows;
  const urls: Record<string, string> = {},
    sizes: Record<string, { width: number; height: number }> = {};
  for (const row of rows) {
    try {
      const url = new URL(row.remote_url);
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      urls[`${row.media_key}/${row.variant}`] = url.href;
      if (row.variant === 'display' && Number(row.width) > 0 && Number(row.height) > 0)
        sizes[row.media_key] = { width: Number(row.width), height: Number(row.height) };
    } catch {
      /* Invalid remote data must not prevent reading the article. */
    }
  }
  const html = item.rendered_html.replace(imageTag, (tag) => {
    const match = attribute(tag, 'src');
    const src = match ? (match[2] ?? match[3] ?? match[4]) : '';
    const reference = /^\/media\/public\/([0-9a-f-]{36})(?:\?variant=(display|original))?$/.exec(src);
    if (!reference) return tag;
    const url = urls[`${reference[1]}/${reference[2] ?? 'display'}`];
    let out = put(put(tag, 'loading', 'lazy'), 'decoding', 'async');
    if (url) out = put(out, 'src', url);
    const size = sizes[reference[1]];
    if (size) out = put(put(out, 'width', String(size.width)), 'height', String(size.height));
    return out;
  });
  return { ...item, rendered_html: html, media_dimensions: sizes, media_urls: urls };
}
