import { open, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { extname, relative as relativePath, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import type { Root } from 'mdast';
import type { ResolvedImage } from '../markdown/render.js';
import { publicPaths, type PublicType } from '../../content/public.js';
import { safePublicUrl } from './validation.js';

export type AssetDocument = {
  directory: string;
  bundle: boolean;
  slug: string;
  type?: PublicType;
  allowedAssets?: ReadonlySet<string>;
};
export const bitmapTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif'
};
export function assetRelativePath(raw: string): string | null {
  let value = raw.startsWith('./') ? raw.slice(2) : raw;
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (!value || /[\\\u0000-\u001f\u007f%?#:]/.test(value)) return null;
  const parts = value.split('/');
  if (parts.some((part) => !part || /^[._]/.test(part))) return null;
  return Object.hasOwn(bitmapTypes, extname(value).toLowerCase()) ? value : null;
}
export async function assetPath(document: AssetDocument, raw: string): Promise<string | null> {
  const relative = assetRelativePath(raw);
  if (!relative || (!document.bundle && !relative.startsWith('assets/'))) return null;
  if (!document.bundle && document.allowedAssets && !document.allowedAssets.has(relative)) return null;
  try {
    const base = await realpath(document.directory);
    // Snapshots contain physical paths. A replaced document directory must not rebase the trust boundary.
    if (base !== resolve(document.directory)) return null;
    const path = await realpath(resolve(base, relative));
    if (!path.startsWith(base + sep) || !Object.hasOwn(bitmapTypes, extname(path).toLowerCase())) return null;
    if (
      relativePath(base, path)
        .split(sep)
        .some((part) => /^[._]/.test(part))
    )
      return null;
    if (!(await stat(path)).isFile()) return null;
    return path;
  } catch {
    return null;
  }
}
const metadataCache = new Map<string, { signature: string; image: { width: number; height: number } }>();
export async function imageDimensions(path: string): Promise<{ width: number; height: number }> {
  const info = await stat(path);
  const signature = `${info.size}:${info.mtimeMs}`;
  const cached = metadataCache.get(path);
  if (cached?.signature === signature) return cached.image;
  const metadata = await sharp(path).metadata();
  if (
    !metadata.width ||
    !metadata.height ||
    !['jpeg', 'png', 'webp', 'gif', 'avif', 'heif'].includes(metadata.format ?? '')
  )
    throw new Error('无效位图');
  const image =
    metadata.orientation && metadata.orientation >= 5
      ? { width: metadata.height, height: metadata.width }
      : { width: metadata.width, height: metadata.height };
  metadataCache.set(path, { signature, image });
  if (metadataCache.size > 2048) metadataCache.delete(metadataCache.keys().next().value!);
  return image;
}
export async function resolveDocumentImage(document: AssetDocument, raw: string): Promise<ResolvedImage | null> {
  if (raw.startsWith('https://') && safePublicUrl(raw)) return { src: raw };
  const path = await assetPath(document, raw);
  const relative = assetRelativePath(raw);
  if (!path || !relative) return null;
  try {
    const prefix = document.type ? `/content-assets/${publicPaths[document.type]}` : '/clippings-assets';
    return {
      src: `${prefix}/${encodeURIComponent(document.slug)}/${relative.split('/').map(encodeURIComponent).join('/')}`,
      ...(await imageDimensions(path))
    };
  } catch {
    return null;
  }
}
export async function prepareImageResolver(document: AssetDocument, source: string, extra: string[] = []) {
  const urls = new Set(extra);
  const tree = unified().use(remarkParse).parse(source) as Root;
  visit(tree, (node) => {
    if (node.type === 'image' || node.type === 'definition') urls.add(node.url);
  });
  const images = new Map<string, ResolvedImage>();
  const allowed = !document.bundle ? new Set<string>() : undefined;
  await Promise.all(
    [...urls].map(async (url) => {
      const resolved = await resolveDocumentImage(document, url);
      if (resolved) {
        images.set(url, resolved);
        if (allowed) {
          const relative = assetRelativePath(url);
          if (relative) allowed.add(relative);
        }
      }
    })
  );
  if (allowed && !Object.isFrozen(document)) document.allowedAssets = allowed;
  return (raw: string): ResolvedImage | null => images.get(raw) ?? null;
}
export async function discoverCover(document: AssetDocument): Promise<string | undefined> {
  if (!document.bundle) return;
  for (const prefix of ['', 'assets/'])
    for (const extension of ['webp', 'avif', 'png', 'jpg', 'jpeg', 'gif']) {
      const relative = `${prefix}cover.${extension}`;
      if (await assetPath(document, relative)) return relative;
    }
}
export const MAX_SERVED_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_META_CACHE = 1024;
const imageMetaCache = new Map<string, { mime: string; etag: string }>();
const sharpFormatMimes: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heif: 'image/avif'
};

export async function imageResponse(
  document: AssetDocument,
  raw: string,
  request: Request,
  privateAsset = false
): Promise<Response> {
  const headers = new Headers({
    'Cache-Control': privateAsset ? 'private, no-store' : 'public, max-age=3600, stale-while-revalidate=86400',
    'X-Content-Type-Options': 'nosniff',
    ...(privateAsset ? { 'Referrer-Policy': 'same-origin' } : {})
  });
  const path = await assetPath(document, raw);
  if (!path) return new Response('Not Found', { status: 404, headers });
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  let streamOwnsHandle = false;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = await handle.stat();
    if (!info.isFile() || info.size <= 0 || info.size > MAX_SERVED_IMAGE_BYTES)
      return new Response('Not Found', { status: 404, headers });
    if ((await assetPath(document, raw)) !== path) return new Response('Not Found', { status: 404, headers });

    const cacheKey = `${path}:${info.ino}:${info.size}:${info.mtimeMs}`;
    let cached = imageMetaCache.get(cacheKey);
    if (!cached) {
      const metadata = await sharp(path).metadata();
      const mime = sharpFormatMimes[metadata.format ?? ''];
      if (!mime || !metadata.width || !metadata.height) return new Response('Not Found', { status: 404, headers });
      const etag = `"${createHash('sha256').update(cacheKey).digest('hex').slice(0, 32)}"`;
      if (imageMetaCache.size >= MAX_META_CACHE) {
        const oldest = imageMetaCache.keys().next().value;
        if (oldest) imageMetaCache.delete(oldest);
      }
      cached = { mime, etag };
      imageMetaCache.set(cacheKey, cached);
    }

    headers.set('Content-Type', cached.mime);
    headers.set('ETag', cached.etag);
    const matches = request.headers
      .get('if-none-match')
      ?.split(',')
      .map((value) => value.trim().replace(/^W\//, ''));
    if (matches?.includes(cached.etag) || matches?.includes('*')) return new Response(null, { status: 304, headers });
    headers.set('Content-Length', String(info.size));
    if (request.method === 'HEAD') return new Response(null, { headers });

    streamOwnsHandle = true;
    const nodeStream = handle.createReadStream({ autoClose: true });
    return new Response(Readable.toWeb(nodeStream) as ReadableStream, { headers });
  } catch {
    return new Response('Not Found', { status: 404, headers });
  } finally {
    if (handle && !streamOwnsHandle) {
      await handle.close().catch(() => undefined);
    }
  }
}
