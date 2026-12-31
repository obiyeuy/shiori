import { open, realpath, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { extname, relative as relativePath, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import type { Root } from 'mdast';
import type { ResolvedImage } from '../markdown/render.js';
import { publicPaths, type PublicType } from '../../content/public.js';
import { safePublicUrl } from './validation.js';
import { IMAGE_WIDTHS } from '../../presentation/images.js';
import { matchesEtag } from '../http-cache.js';
import { imageInfo, resizedImage, ImageBusyError, MAX_SERVED_IMAGE_BYTES } from './image-processing.js';
export { MAX_SERVED_IMAGE_BYTES } from './image-processing.js';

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
export async function imageDimensions(path: string): Promise<{ width: number; height: number }> {
  const { width, height } = await imageInfo(path);
  return { width, height };
}
export async function resolveDocumentImage(document: AssetDocument, raw: string): Promise<ResolvedImage | null> {
  if (raw.startsWith('https://') && safePublicUrl(raw)) return { src: raw };
  const path = await assetPath(document, raw);
  const relative = assetRelativePath(raw);
  if (!path || !relative) return null;
  try {
    const { hash, width, height } = await imageInfo(path);
    const prefix = document.type ? `/content-assets/${publicPaths[document.type]}` : '/clippings-assets';
    return {
      src: `${prefix}/${encodeURIComponent(document.slug)}/${relative.split('/').map(encodeURIComponent).join('/')}?v=${hash}`,
      width,
      height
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
  // Read metadata serially so a large document cannot enqueue unbounded source buffers.
  for (const url of urls) {
    const resolved = await resolveDocumentImage(document, url);
    if (resolved) {
      images.set(url, resolved);
      if (allowed) {
        const relative = assetRelativePath(url);
        if (relative) allowed.add(relative);
      }
    }
  }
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
  const failureHeaders = new Headers(headers);
  failureHeaders.set('Cache-Control', 'private, no-store');
  const query = new URL(request.url).searchParams;
  const widths = query.getAll('w'),
    versions = query.getAll('v');
  const width = widths.length ? Number(widths[0]) : undefined;
  if (
    [...query.keys()].some((key) => !['w', 'v'].includes(key)) ||
    widths.length > 1 ||
    versions.length > 1 ||
    (width !== undefined && (!IMAGE_WIDTHS.some((value) => value === width) || String(width) !== widths[0])) ||
    (versions.length && !/^[a-f0-9]{24}$/.test(versions[0]))
  )
    return new Response('无效图片参数', { status: 400, headers: failureHeaders });
  const path = await assetPath(document, raw);
  if (!path) return new Response('Not Found', { status: 404, headers: failureHeaders });
  let handle: Awaited<ReturnType<typeof open>> | null = null;
  let streamOwnsHandle = false;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = await handle.stat();
    if (!info.isFile() || info.size <= 0 || info.size > MAX_SERVED_IMAGE_BYTES)
      return new Response('Not Found', { status: 404, headers: failureHeaders });
    if ((await assetPath(document, raw)) !== path)
      return new Response('Not Found', { status: 404, headers: failureHeaders });

    const image = await imageInfo(path, handle);
    if (versions.length && versions[0] !== image.hash)
      return new Response('Not Found', { status: 404, headers: failureHeaders });
    if (!privateAsset && versions.length) headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    const variant = width && !image.animated ? await resizedImage(handle, image, width) : null;
    const etag = variant?.etag ?? `"${image.hash}"`;
    headers.set('Content-Type', variant?.mime ?? image.mime);
    headers.set('ETag', etag);
    if (matchesEtag(request, etag)) return new Response(null, { status: 304, headers });
    headers.set('Content-Length', String(variant?.body.byteLength ?? info.size));
    if (request.method === 'HEAD') return new Response(null, { headers });
    if (variant) return new Response(new Uint8Array(variant.body), { headers });

    const nodeStream = handle.createReadStream({ autoClose: true, start: 0 });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    streamOwnsHandle = true;
    return new Response(webStream, { headers });
  } catch (error) {
    if (error instanceof ImageBusyError)
      return new Response('图片处理繁忙', {
        status: 503,
        headers: { ...Object.fromEntries(failureHeaders), 'Retry-After': '1' }
      });
    return new Response('Not Found', { status: 404, headers: failureHeaders });
  } finally {
    if (handle && !streamOwnsHandle) {
      await handle.close().catch(() => undefined);
    }
  }
}
