import type { FileHandle } from 'node:fs/promises';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ByteCache } from '../../src/lib/server/byte-cache';
import {
  imageInfo,
  resizedImage,
  IMAGE_CACHE_BYTES,
  type EncodedImage
} from '../../src/lib/server/content/image-processing';
import { COVER_CACHE_BYTES, MAX_COVER_BYTES, createCoverCache } from '../../src/lib/server/music/cover-cache';
import { LruModel } from '../helpers/lru-model';
import { seededRandom } from '../helpers/seeded-random';

vi.mock('$env/dynamic/private', () => ({ env: {} }));
afterEach(() => vi.restoreAllMocks());
const request = () => new Request('https://site.test/api/music/cover/song', { method: 'HEAD' });
const png = (value: number) =>
  sharp({ create: { width: 12, height: 8, channels: 3, background: { r: value, g: 80, b: 160 } } })
    .png()
    .toBuffer();

function imageSource(body: Buffer, ino = 1) {
  let reads = 0;
  const handle = {
    stat: async () => ({ isFile: () => true, ino, size: body.length, mtimeMs: 1, ctimeMs: 1 }),
    read: async (target: Buffer, offset: number, length: number, position: number) => {
      reads++;
      const bytesRead = body.copy(target, offset, position, position + length);
      return { bytesRead };
    }
  } as unknown as FileHandle;
  return {
    handle,
    get reads() {
      return reads;
    }
  };
}

describe('seeded bounded LRU properties', () => {
  it.each([1, 0x19ab, 0x4729, 0xe31])('matches an independent model for 768 operations, seed %i', (seed) => {
    const random = seededRandom(seed);
    const limit = 17 + Math.floor(random() * 96),
      entries = 1 + Math.floor(random() * 9),
      ttl = 23;
    const cache = new ByteCache<number>(limit, entries, ttl),
      model = new LruModel<number>(limit, entries, ttl);
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const keys = Array.from({ length: 19 }, (_, index) => `key-${index}`);
    for (let step = 0; step < 768; step++) {
      const key = keys[Math.floor(random() * keys.length)],
        operation = Math.floor(random() * 5);
      if (operation <= 1) {
        const bytes =
          operation === 0
            ? [NaN, Infinity, -Infinity, -1, 0, 1.5, limit + 1, Number.MAX_SAFE_INTEGER + 1][Math.floor(random() * 8)]
            : 1 + Math.floor(random() * limit);
        expect(cache.set(key, step, bytes), `seed ${seed}, step ${step}`).toBe(model.set(key, step, bytes, now));
      } else if (operation === 2) now += [1, ttl - 1, ttl, ttl + 1][Math.floor(random() * 4)];
      else expect(cache.get(key), `seed ${seed}, step ${step}`).toBe(model.get(key, now));
      expect([cache.bytes, cache.size]).toEqual([model.bytes, model.size]);
      expect(cache.bytes).toBeLessThanOrEqual(limit);
      expect(cache.size).toBeLessThanOrEqual(entries);
      if (step % 97 === 0) for (const candidate of keys) expect(cache.get(candidate)).toBe(model.get(candidate, now));
    }
    now += ttl;
    for (const key of keys) expect(cache.get(key)).toBeUndefined();
    expect([cache.bytes, cache.size]).toEqual([0, 0]);
  });

  it('preserves both order and existing values when invalid replacements are rejected', () => {
    for (const [bytes, entries] of [
      [8, 2],
      [2, 8],
      [8, 0]
    ]) {
      const cache = new ByteCache<string>(bytes, entries);
      cache.set('old', 'old', 1);
      cache.set('new', 'new', 1);
      for (const invalid of [0, -1, NaN, Infinity, 1.5, bytes + 1])
        expect(cache.set('old', 'bad', invalid)).toBe(false);
      cache.set('third', 'third', 1);
      expect(cache.get('old')).toBeUndefined();
      expect(cache.get('new')).toBe(entries ? 'new' : undefined);
      expect(cache.get('third')).toBe(entries ? 'third' : undefined);
    }
  });

  it('keeps real image variants within their entry and byte bounds over 640 seeded reads and evictions', async () => {
    const writes = vi.spyOn(ByteCache.prototype, 'set');
    const sources = [];
    for (let index = 0; index < 180; index++) {
      const body = await png(index);
      const { handle } = imageSource(body, index + 1);
      sources.push({ handle, info: await imageInfo(`/virtual/variant-${index}`, handle) });
    }
    const model = new LruModel<EncodedImage>(IMAGE_CACHE_BYTES, 128),
      random = seededRandom(0x813);
    let hits = 0,
      misses = 0;
    for (let step = 0; step < 640; step++) {
      const source = sources[step < sources.length ? step : Math.floor(random() * sources.length)];
      const width = [480, 800, 1200][Math.floor(random() * 3)],
        key = `${source.info.hash}:${width}:webp-78`;
      const expected = model.get(key, 0),
        actual = await resizedImage(source.handle, source.info, width);
      if (expected) {
        expect(actual).toBe(expected);
        hits++;
      } else {
        model.set(key, actual, actual.body.length, 0);
        misses++;
      }
      const cache = writes.mock.contexts[0] as ByteCache<EncodedImage>;
      expect([cache.bytes, cache.size]).toEqual([model.bytes, model.size]);
      expect(cache.bytes).toBeLessThanOrEqual(IMAGE_CACHE_BYTES);
      expect(cache.size).toBeLessThanOrEqual(128);
    }
    expect(hits).toBeGreaterThan(30);
    expect(misses).toBeGreaterThan(128);
  });

  it('promotes metadata hits and evicts the oldest of 1024 paths before 640 seeded probes', async () => {
    const source = imageSource(await png(240));
    const model = new LruModel<Awaited<ReturnType<typeof imageInfo>>>(1024, 1024);
    const paths = Array.from({ length: 1100 }, (_, index) => `/virtual/metadata-${index}`);
    async function probe(index: number) {
      const path = paths[index],
        expected = model.get(path, 0),
        reads = source.reads;
      const info = await imageInfo(path, source.handle);
      expect(source.reads - reads).toBe(expected ? 0 : 1);
      if (expected) expect(info).toBe(expected);
      else model.set(path, info, 1, 0);
    }
    // Earlier variant tests also populated metadata; a full model-sized fill displaces those paths.
    for (let index = 0; index < 1024; index++) await probe(index);
    await probe(0);
    await probe(1024);
    await probe(0);
    await probe(1);
    const random = seededRandom(0x1024);
    for (let step = 0; step < 640; step++) await probe(Math.floor(random() * paths.length));
  });

  it('matches the cover LRU over 640 seeded requests, exact expiry and oversized upstream failures', async () => {
    const random = seededRandom(0xc0fe),
      source = await png(12);
    const sizes = [source.length, 128 * 1024, MAX_COVER_BYTES / 2, MAX_COVER_BYTES];
    const bodies = sizes.map((size) => {
      const body = Buffer.alloc(size);
      source.copy(body);
      return body;
    });
    const model = new LruModel<number>(COVER_CACHE_BYTES, 128, 29);
    let now = 1000,
      loads = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const load = vi.fn(async (id: string) => {
      const index = Number(id);
      if (index % 13 === 0)
        return new Response('too large', { headers: { 'content-length': String(MAX_COVER_BYTES + 1) } });
      return new Response(new Uint8Array(bodies[index % bodies.length]), { headers: { 'content-type': 'image/png' } });
    });
    const service = createCoverCache(load, 29);
    for (let step = 0; step < 640; step++) {
      if (step % 41 === 0) now += 29;
      const id = Math.floor(random() * 160),
        key = String(id),
        cached = model.get(key, now);
      if (cached === undefined) loads++;
      const expected = id % 13 === 0 ? undefined : bodies[id % bodies.length].length;
      const response = await service.response(key, request());
      expect(load).toHaveBeenCalledTimes(loads);
      expect(response.status).toBe(expected ? 200 : 404);
      expect(await response.text()).toBe('');
      if (expected) {
        expect(response.headers.get('content-length')).toBe(String(expected));
        if (cached === undefined) model.set(key, expected, expected, now);
      }
      expect([service.cache.bytes, service.cache.size]).toEqual([model.bytes, model.size]);
      expect(service.cache.bytes).toBeLessThanOrEqual(COVER_CACHE_BYTES);
      expect(service.cache.size).toBeLessThanOrEqual(128);
    }
  });
});
