import { open, type FileHandle } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ByteCache } from '../byte-cache.js';

export const MAX_SERVED_IMAGE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 8_000_000;
export const IMAGE_CACHE_BYTES = 12 * 1024 * 1024;
export const MAX_TRANSFORM_INPUT = 12 * 1024 * 1024;
// Only one decode/resize can run at a time, in addition to the bounded encoded-image caches.
// Disable libvips' separate working-set cache on the small production container.
sharp.cache(false);
sharp.concurrency(1);
type ImageInfo = { hash: string; mime: string; width: number; height: number; animated: boolean };
export type EncodedImage = { body: Buffer; mime: string; etag: string };
const variants = new ByteCache<EncodedImage>(IMAGE_CACHE_BYTES, 128);
const metadata = new Map<string, { signature: string; info: ImageInfo }>();
const pending = new Map<string, Promise<EncodedImage>>();
const mimes: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heif: 'image/avif'
};

export class ImageBusyError extends Error {}
export const MAX_IMAGE_QUEUE = 8;

/** Positional reads stay bounded even when a source grows after its initial stat. */
export async function readImageSource(handle: FileHandle, limit: number): Promise<Buffer> {
  const before = await handle.stat();
  if (!before.isFile() || before.size <= 0 || before.size > limit) throw new Error('无效位图');
  const body = Buffer.alloc(before.size);
  let offset = 0;
  while (offset < body.length) {
    const { bytesRead } = await handle.read(body, offset, body.length - offset, offset);
    if (!bytesRead) throw new Error('图片已变更');
    offset += bytesRead;
  }
  const after = await handle.stat();
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs)
    throw new Error('图片已变更');
  return body;
}
let processing = false;
const waiting: (() => void)[] = [];
async function processImage<T>(job: () => Promise<T>): Promise<T> {
  if (processing) {
    if (waiting.length >= MAX_IMAGE_QUEUE) throw new ImageBusyError('图片处理繁忙');
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else processing = true;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else processing = false;
  }
}

export async function imageInfo(path: string, source?: FileHandle): Promise<ImageInfo> {
  const handle = source ?? (await open(path, constants.O_RDONLY | constants.O_NOFOLLOW));
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size <= 0 || info.size > MAX_SERVED_IMAGE_BYTES) throw new Error('无效位图');
    const signature = `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
    const cached = metadata.get(path);
    if (cached?.signature === signature) {
      metadata.delete(path);
      metadata.set(path, cached);
      return cached.info;
    }
    return await processImage(async () => {
      const body = await readImageSource(handle, MAX_SERVED_IMAGE_BYTES);
      const detail = await sharp(body, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
      const mime = mimes[detail.format ?? ''];
      if (
        !mime ||
        !detail.width ||
        !detail.height ||
        (detail.pageHeight ?? detail.height) * detail.width * (detail.pages ?? 1) > MAX_IMAGE_PIXELS
      )
        throw new Error('无效位图');
      const rotated = detail.orientation && detail.orientation >= 5;
      const result = {
        mime,
        hash: createHash('sha256').update(body).digest('hex').slice(0, 24),
        width: rotated ? detail.height : detail.width,
        height: rotated ? detail.width : detail.height,
        animated: detail.format === 'gif' || (detail.pages ?? 1) > 1
      };
      metadata.delete(path);
      if (metadata.size >= 1024) metadata.delete(metadata.keys().next().value!);
      metadata.set(path, { signature, info: result });
      return result;
    });
  } finally {
    if (!source) await handle.close();
  }
}

export async function resizedImage(handle: FileHandle, info: ImageInfo, width: number): Promise<EncodedImage> {
  const key = `${info.hash}:${width}:webp-78`;
  const cached = variants.get(key);
  if (cached) return cached;
  const existing = pending.get(key);
  if (existing) return existing;
  const result = processImage(async () => {
    const source = await readImageSource(handle, MAX_TRANSFORM_INPUT);
    if (createHash('sha256').update(source).digest('hex').slice(0, 24) !== info.hash) throw new Error('图片已变更');
    const body = await sharp(source, { limitInputPixels: MAX_IMAGE_PIXELS })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 78, effort: 3 })
      .toBuffer();
    const image = { body, mime: 'image/webp', etag: `"${createHash('sha256').update(body).digest('hex')}"` };
    variants.set(key, image, body.byteLength);
    return image;
  }).finally(() => pending.delete(key));
  pending.set(key, result);
  return result;
}
