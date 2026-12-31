import { open, symlink } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { fileContentFixture } from '../helpers/file-content';
import { assetPath, imageResponse } from '../../src/lib/server/content/assets';
import {
  imageInfo,
  ImageBusyError,
  MAX_IMAGE_QUEUE,
  readImageSource
} from '../../src/lib/server/content/image-processing';
import { ByteCache } from '../../src/lib/server/byte-cache';

async function fixtureImage() {
  const fixture = await fileContentFixture();
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#abc' } })
    .png()
    .toBuffer();
  await fixture.put('articles/chaos/index.md', '# 正文');
  await fixture.put('articles/chaos/assets/valid.png', bytes);
  const asset = {
    directory: resolve(fixture.root, 'articles/chaos'),
    bundle: true,
    slug: 'chaos',
    type: 'article' as const
  };
  return { fixture, asset, bytes };
}

describe('image fault injection', () => {
  it('rejects traversal, encoded traversal, hidden paths and external symbolic links', async () => {
    const { fixture, asset } = await fixtureImage();
    const outside = await fileContentFixture();
    await outside.put('external.png', 'private');
    await symlink(resolve(outside.root, 'external.png'), resolve(fixture.root, 'articles/chaos/assets/link.png'));
    for (const raw of [
      '../external.png',
      '%2e%2e/external.png',
      'assets/%252e%252e/x.png',
      'assets\\x.png',
      '/etc/x.png',
      '.private.png',
      'assets/link.png'
    ])
      expect(await assetPath(asset, raw), raw).toBeNull();
  });
  it('rejects truncated headers and whole-animation pixel bombs without exposing source bytes', async () => {
    const { fixture, asset, bytes } = await fixtureImage();
    await fixture.put('articles/chaos/assets/truncated.png', bytes.subarray(0, 12));
    // Individually safe frames must also fit the aggregate pixel budget.
    const pixels = Buffer.alloc(1000 * 9000 * 3);
    for (let n = 0; n < 9; n++) pixels.fill(n * 20, n * 3_000_000, (n + 1) * 3_000_000);
    const frames = await sharp(pixels, { raw: { width: 1000, height: 9000, channels: 3, pageHeight: 1000 } })
      .gif({ delay: [10, 20, 30, 40, 50, 60, 70, 80, 90] })
      .toBuffer();
    await fixture.put('articles/chaos/assets/frames.gif', frames);
    for (const name of ['truncated.png', 'frames.gif']) {
      const response = await imageResponse(asset, `assets/${name}`, new Request('https://site.test/image?w=480'), true);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('Not Found');
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
  });
  it('caps encoded reads and rejects growth after a successful initial stat', async () => {
    const { fixture, bytes } = await fixtureImage();
    const handle = await open(resolve(fixture.root, 'articles/chaos/assets/valid.png'), 'r');
    try {
      await expect(readImageSource(handle, bytes.length - 1)).rejects.toThrow('无效位图');
      expect(await readImageSource(handle, bytes.length)).toEqual(bytes);
      expect(await readImageSource(handle, bytes.length)).toEqual(bytes);
      const original = await handle.stat();
      const stat = vi.spyOn(handle, 'stat');
      stat
        .mockResolvedValueOnce(original)
        .mockResolvedValueOnce({ ...original, size: original.size + 1 } as typeof original);
      await expect(readImageSource(handle, bytes.length)).rejects.toThrow('图片已变更');
      stat.mockRestore();
    } finally {
      await handle.close();
    }
  });
  it('fills the processing queue, returns 503 without retaining failed work, then recovers', async () => {
    const { asset, bytes } = await fixtureImage();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const file = {
      stat: async () => ({ isFile: () => true, size: bytes.length, ino: 1, mtimeMs: 1, ctimeMs: 1 }),
      read: async (target: Buffer) => {
        await gate;
        bytes.copy(target);
        return { bytesRead: bytes.length };
      }
    } as unknown as FileHandle;
    const jobs = Array.from({ length: MAX_IMAGE_QUEUE + 1 }, (_, n) => imageInfo(`/virtual/queue-${n}`, file));
    await vi.waitFor(async () => {
      const busy = await imageResponse(asset, 'assets/valid.png', new Request('https://site.test/image?w=480'), true);
      expect(busy.status).toBe(503);
      expect(busy.headers.get('retry-after')).toBe('1');
      expect(busy.headers.get('cache-control')).toContain('no-store');
    });
    await expect(imageInfo('/virtual/overflow', file)).rejects.toBeInstanceOf(ImageBusyError);
    release();
    expect(await Promise.all(jobs)).toHaveLength(MAX_IMAGE_QUEUE + 1);
    const recovered = await imageResponse(
      asset,
      'assets/valid.png',
      new Request('https://site.test/image?w=480'),
      true
    );
    expect(recovered.status).toBe(200);
    expect(recovered.headers.get('cache-control')).toBe('private, no-store');
    await recovered.arrayBuffer();
  });
  it('keeps byte accounting valid during eviction storms, replacement and expiration', () => {
    const cache = new ByteCache<string>(256, 8, 100);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      for (let n = 0; n < 2000; n++) {
        cache.set(String(n % 17), 'value', 1 + (n % 128));
        cache.get(String((n + 3) % 17));
        expect(cache.bytes).toBeGreaterThanOrEqual(0);
        expect(cache.bytes).toBeLessThanOrEqual(256);
        expect(cache.size).toBeLessThanOrEqual(8);
      }
      cache.set('retained', 'value', 1);
      for (const size of [NaN, Infinity, -1, 0, 257, 1.5]) expect(cache.set('retained', 'bad', size)).toBe(false);
      expect(cache.get('retained')).toBe('value');
      clock.mockReturnValue(1100);
      for (let n = 0; n < 17; n++) cache.get(String(n));
      expect(cache.get('retained')).toBeUndefined();
      expect(cache.bytes).toBe(0);
    } finally {
      clock.mockRestore();
    }
  });
});
