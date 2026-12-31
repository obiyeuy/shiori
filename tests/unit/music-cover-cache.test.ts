import { afterEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
vi.mock('$env/dynamic/private', () => ({ env: {} }));
import { COVER_CACHE_BYTES, MAX_COVER_BYTES, createCoverCache } from '../../src/lib/server/music/cover-cache';
import { MusicServiceError } from '../../src/lib/server/music/playlist';
import { IMAGE_CACHE_BYTES } from '../../src/lib/server/content/image-processing';

const request = (headers?: HeadersInit, method = 'GET') =>
  new Request('https://site.test/api/music/cover/song', { headers, method });
const png = () =>
  sharp({ create: { width: 24, height: 24, channels: 3, background: '#aabbcc' } })
    .png()
    .toBuffer();
afterEach(() => vi.restoreAllMocks());

describe('bounded music cover cache', () => {
  it('coalesces concurrent upstream fetches and returns strong ETag, 304, HEAD and media security headers', async () => {
    const body = await png();
    const load = vi.fn(async () => new Response(new Uint8Array(body), { headers: { 'content-type': 'image/png' } }));
    const service = createCoverCache(load);
    const [first, second] = await Promise.all([service.response('one', request()), service.response('one', request())]);
    expect(load).toHaveBeenCalledOnce();
    expect(Buffer.from(await first.arrayBuffer())).toEqual(body);
    expect(Buffer.from(await second.arrayBuffer())).toEqual(body);
    const tag = first.headers.get('etag')!;
    const conditional = await service.response('one', request({ 'if-none-match': `W/${tag}` }));
    expect(conditional.status).toBe(304);
    expect(await conditional.text()).toBe('');
    for (const response of [first, conditional]) {
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toContain('public, max-age=3600');
    }
    const head = await service.response('one', request(undefined, 'HEAD'));
    expect(head.headers.get('content-length')).toBe(String(body.length));
    expect(await head.text()).toBe('');
    expect(load).toHaveBeenCalledOnce();
    const parameterized = createCoverCache(
      async () => new Response(new Uint8Array(body), { headers: { 'content-type': 'Image/PNG; charset=binary' } })
    );
    const normalized = await parameterized.response('param', request());
    expect(normalized.status).toBe(200);
    expect(normalized.headers.get('content-type')).toBe('image/png');
  });
  it('expires old responses and never caches failures or invalid images', async () => {
    const body = await png();
    let now = 100;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const load = vi.fn(async () => new Response(new Uint8Array(body), { headers: { 'content-type': 'image/png' } }));
    const service = createCoverCache(load, 100);
    await service.response('one', request());
    now += 101;
    await service.response('one', request());
    expect(load).toHaveBeenCalledTimes(2);
    const invalid = vi.fn(async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } }));
    const rejected = createCoverCache(invalid);
    for (let n = 0; n < 2; n++) {
      const response = await rejected.response('bad', request());
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.headers.get('content-security-policy')).toContain('sandbox');
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(invalid).toHaveBeenCalledTimes(2);
    expect(rejected.cache.size).toBe(0);
    const oversized = await sharp({ create: { width: 2200, height: 2000, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    const huge = createCoverCache(
      async () => new Response(new Uint8Array(oversized), { headers: { 'content-type': 'image/png' } })
    );
    expect((await huge.response('pixels', request())).status).toBe(404);
    expect(huge.cache.size).toBe(0);
    const disguised = createCoverCache(
      async () => new Response('<svg width="24" height="24"></svg>', { headers: { 'content-type': 'image/png' } })
    );
    expect((await disguised.response('svg', request())).status).toBeGreaterThanOrEqual(400);
  });
  it('bounds bytes and entries with LRU eviction under many distinct IDs', async () => {
    const padded = Buffer.alloc(MAX_COVER_BYTES / 2);
    (await png()).copy(padded);
    const load = vi.fn(async () => new Response(new Uint8Array(padded), { headers: { 'content-type': 'image/png' } }));
    const service = createCoverCache(load);
    for (let n = 0; n < 20; n++) {
      await service.response(String(n), request());
      expect(service.cache.bytes).toBeLessThanOrEqual(COVER_CACHE_BYTES);
      expect(service.cache.size).toBeLessThanOrEqual(128);
    }
    const count = load.mock.calls.length;
    await service.response('0', request());
    expect(load.mock.calls.length).toBe(count + 1);
    expect(IMAGE_CACHE_BYTES + COVER_CACHE_BYTES).toBe(20 * 1024 * 1024);
  });
  it('stops oversized streams without trusting Content-Length and caps concurrent unique misses', async () => {
    let cancelled = false;
    const large = createCoverCache(
      async () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(new Uint8Array(MAX_COVER_BYTES + 1));
            },
            cancel() {
              cancelled = true;
            }
          }),
          { headers: { 'content-type': 'image/png' } }
        )
    );
    expect((await large.response('large', request())).status).toBe(404);
    expect(cancelled).toBe(true);
    expect(large.cache.bytes).toBe(0);
    const body = await png();
    const releases: (() => void)[] = [];
    const busy = createCoverCache(
      () =>
        new Promise((resolve) =>
          releases.push(() => resolve(new Response(new Uint8Array(body), { headers: { 'content-type': 'image/png' } })))
        )
    );
    const work = [0, 1, 2, 3].map((n) => busy.response(String(n), request()));
    expect((await busy.response('fifth', request())).status).toBe(503);
    releases.forEach((release) => release());
    expect((await Promise.all(work)).every((response) => response.ok)).toBe(true);
    expect((await busy.response('x'.repeat(257), request())).status).toBe(400);
  });
});

it('rejects bitmap magic inconsistent with the declared MIME and recovers after upstream stream failures', async () => {
  const body = await png();
  const mismatched = createCoverCache(
    async () => new Response(new Uint8Array(body), { headers: { 'content-type': 'image/jpeg' } })
  );
  expect((await mismatched.response('bad-type', request())).status).toBe(404);
  expect(mismatched.cache.bytes).toBe(0);
  let attempts = 0;
  const service = createCoverCache(async () => {
    if (++attempts === 1)
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new Error('upstream failure'));
          }
        })
      );
    return new Response(new Uint8Array(body), { headers: { 'content-type': 'image/png' } });
  });
  expect((await service.response('retry', request())).status).toBe(503);
  expect((await service.response('retry', request())).status).toBe(200);
  expect(attempts).toBe(2);
});

it('maps upstream authentication errors to 502 with sandbox and no-store headers', async () => {
  const authFail = createCoverCache(async () => {
    throw new MusicServiceError('authentication');
  });
  const response = await authFail.response('auth-err', request());
  expect(response.status).toBe(502);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('content-security-policy')).toContain('sandbox');
});
