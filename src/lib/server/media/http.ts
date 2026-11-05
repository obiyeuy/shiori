import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import type { RequestEvent } from '@sveltejs/kit';
import { getDb } from '../db/client.js';
import { runtimeConfigFromEnv } from '../config.js';
import { MediaService } from './service.js';

export type ByteRange = { start: number; end: number };
export function parseByteRange(value: string | null, size: number): ByteRange | null | false {
  if (value === null) return null;
  if (!Number.isSafeInteger(size) || size < 0) return false;
  if (size === 0) return false;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) return false;
  const total = BigInt(size);
  if (!match[1]) {
    const suffix = BigInt(match[2]);
    if (suffix <= 0n) return false;
    return { start: suffix >= total ? 0 : size - Number(suffix), end: size - 1 };
  }
  const startValue = BigInt(match[1]);
  if (startValue >= total) return false;
  const requestedEnd = match[2] ? BigInt(match[2]) : total - 1n;
  if (startValue > requestedEnd) return false;
  return { start: Number(startValue), end: requestedEnd >= total ? size - 1 : Number(requestedEnd) };
}
export async function serveMedia(event: RequestEvent, privateRoute: boolean) {
  if (privateRoute && !event.locals.owner) return new Response('请先登录', { status: 401 });
  try {
    const file = await new MediaService(getDb(), runtimeConfigFromEnv().mediaRoot).authorizeMedia(
      privateRoute,
      event.params.key!,
      event.url.searchParams.get('variant') ?? 'display'
    );
    const headers: Record<string, string> = {
      'content-type': file.mime,
      'x-content-type-options': 'nosniff',
      'cache-control': privateRoute ? 'private, no-store' : 'public, max-age=31536000, immutable',
      'content-security-policy': "default-src 'none'; sandbox",
      'accept-ranges': 'bytes',
      'content-disposition':
        event.url.searchParams.get('variant') === 'original'
          ? `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(file.name)}`
          : 'inline'
    };
    const range = parseByteRange(event.request.headers.get('range'), file.bytes);
    if (range === false)
      return new Response(null, {
        status: 416,
        headers: { ...headers, 'content-range': `bytes */${file.bytes}`, 'content-length': '0' }
      });
    const start = range?.start ?? 0;
    const end = range?.end ?? Math.max(0, file.bytes - 1);
    const status = range ? 206 : 200;
    if (range) headers['content-range'] = `bytes ${start}-${end}/${file.bytes}`;
    headers['content-length'] = String(range ? end - start + 1 : file.bytes);
    const body =
      event.request.method === 'HEAD' || file.bytes === 0
        ? null
        : (Readable.toWeb(createReadStream(file.path, { start, end })) as ReadableStream);
    return new Response(body, { status, headers });
  } catch {
    return new Response('媒体不存在或无法读取', { status: 404, headers: { 'cache-control': 'no-store' } });
  }
}
