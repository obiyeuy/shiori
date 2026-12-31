import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ByteCache } from '../byte-cache.js';
import { matchesEtag } from '../http-cache.js';
import { coverSong, mediaSecurityHeaders } from './navidrome.js';
import { MusicServiceError } from './playlist.js';

export const COVER_CACHE_BYTES = 8 * 1024 * 1024;
export const MAX_COVER_BYTES = 1024 * 1024;
type Cover = { body: Uint8Array<ArrayBuffer>; type: string; etag: string };
const failure = (status: number) =>
  new Response(null, {
    status,
    headers: { ...mediaSecurityHeaders, 'cache-control': 'no-store' }
  });

export function createCoverCache(load: (id: string) => Promise<Response> = coverSong, ttlMs = 3600_000) {
  const cache = new ByteCache<Cover>(COVER_CACHE_BYTES, 128, ttlMs);
  const pending = new Map<string, Promise<Cover | null>>();
  async function read(id: string): Promise<Cover | null> {
    const response = await load(id);
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_COVER_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      return null;
    }
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_COVER_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const body = Buffer.concat(chunks, bytes);
    // Header-only inspection never decodes the upstream image into a large pixel buffer.
    const image = await sharp(body, { limitInputPixels: 4_000_000 })
      .metadata()
      .catch(() => null);
    if (
      !image?.width ||
      !image.height ||
      (image.pageHeight ?? image.height) * image.width * (image.pages ?? 1) > 4_000_000
    )
      return null;
    const type = (response.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
    const formats: Record<string, string> = {
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
      avif: 'image/avif',
      heif: 'image/avif'
    };
    if (formats[image.format ?? ''] !== type) return null;
    const cover = { body: new Uint8Array(body), type, etag: `"${createHash('sha256').update(body).digest('hex')}"` };
    cache.set(id, cover, bytes);
    return cover;
  }
  return {
    cache,
    async response(id: string, request: Request): Promise<Response> {
      if (!id.trim() || id.length > 256 || /[\u0000-\u001f\u007f]/.test(id)) return failure(400);
      try {
        let cover = cache.get(id);
        if (!cover) {
          let work = pending.get(id);
          if (!work) {
            // At most four 1 MiB upstream bodies are buffered concurrently, even for unique IDs.
            if (pending.size >= 4) return failure(503);
            work = read(id).finally(() => pending.delete(id));
            pending.set(id, work);
          }
          cover = (await work) ?? undefined;
        }
        if (!cover) return failure(404);
        const headers = {
          ...mediaSecurityHeaders,
          'content-type': cover.type,
          'cache-control': 'public, max-age=3600, stale-while-revalidate=86400',
          etag: cover.etag
        };
        if (matchesEtag(request, cover.etag)) return new Response(null, { status: 304, headers });
        return new Response(request.method === 'HEAD' ? null : cover.body, {
          headers: { ...headers, 'content-length': String(cover.body.byteLength) }
        });
      } catch (error) {
        return failure(error instanceof MusicServiceError && error.kind === 'authentication' ? 502 : 503);
      }
    }
  };
}

export const coverCache = createCoverCache();
