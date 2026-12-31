import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { fileContentFixture } from '../helpers/file-content';
import { imageResponse, resolveDocumentImage } from '../../src/lib/server/content/assets';
import { IMAGE_CACHE_BYTES, MAX_IMAGE_PIXELS } from '../../src/lib/server/content/image-processing';
import { ByteCache } from '../../src/lib/server/byte-cache';
import { IMAGE_WIDTHS, imageSrcset, sizedImage, coverLoading } from '../../src/lib/presentation/images';

async function bitmap() {
  const fixture = await fileContentFixture();
  await fixture.put(
    'articles/pictures/photo.png',
    await sharp({
      create: { width: 1920, height: 1080, channels: 3, background: '#546b7a' }
    })
      .png()
      .toBuffer()
  );
  const asset = {
    directory: resolve(fixture.root, 'articles/pictures'),
    bundle: true,
    slug: 'pictures',
    type: 'article' as const
  };
  const resolved = (await resolveDocumentImage(asset, 'photo.png'))!;
  const request = (query = '', init?: RequestInit) => new Request(`https://site.test${resolved.src}${query}`, init);
  return { fixture, asset, resolved, request };
}

describe('responsive content images', () => {
  it('serves only fixed width variants, never upscales, and gives each encoded body a strong validator', async () => {
    const { asset, resolved, request } = await bitmap();
    expect(resolved.src).toMatch(/\?v=[a-f0-9]{24}$/);
    const etags = new Set<string>();
    for (const width of IMAGE_WIDTHS) {
      const response = await imageResponse(asset, 'photo.png', request(`&w=${width}`));
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/webp');
      expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      const body = Buffer.from(await response.arrayBuffer());
      expect((await sharp(body).metadata()).width).toBe(width);
      expect(response.headers.get('content-length')).toBe(String(body.length));
      etags.add(response.headers.get('etag')!);
    }
    expect(etags.size).toBe(IMAGE_WIDTHS.length);
    const first = await imageResponse(asset, 'photo.png', request('&w=480'));
    for (const tag of [first.headers.get('etag')!, `W/${first.headers.get('etag')}`, '*']) {
      const response = await imageResponse(
        asset,
        'photo.png',
        request('&w=480', { headers: { 'if-none-match': tag } })
      );
      expect(response.status).toBe(304);
      expect(await response.text()).toBe('');
      expect(response.headers.get('cache-control')).toContain('immutable');
    }
    const head = await imageResponse(asset, 'photo.png', request('&w=480', { method: 'HEAD' }));
    expect(head.headers.get('etag')).toBe(first.headers.get('etag'));
    expect(await head.text()).toBe('');
    await (await imageResponse(asset, 'photo.png', request('&w=480'))).arrayBuffer();
  });
  it('rejects cache-busting widths, duplicate parameters, invalid versions and unknown keys', async () => {
    const { asset, request } = await bitmap();
    for (const query of [
      '&w=99999999',
      '&w=0',
      '&w=-480',
      '&w=0480',
      '&w=NaN',
      '&w=480&w=800',
      '&v=extra',
      '&random=1'
    ]) {
      const response = await imageResponse(asset, 'photo.png', request(query));
      expect(response.status, query).toBe(400);
      expect(response.headers.get('cache-control')).toContain('no-store');
    }
    const stale = await imageResponse(asset, 'photo.png', new Request('https://site.test/image?v=' + '0'.repeat(24)));
    expect(stale.status).toBe(404);
    expect(stale.headers.get('cache-control')).toBe('private, no-store');
    const missing = await imageResponse(asset, 'absent.png', new Request('https://site.test/image'));
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('private, no-store');
    const { fixture } = await bitmap();
    await fixture.put('articles/pictures/empty.png', '');
    const emptyAsset = {
      directory: resolve(fixture.root, 'articles/pictures'),
      bundle: true,
      slug: 'pictures',
      type: 'article' as const
    };
    const empty = await imageResponse(emptyAsset, 'empty.png', new Request('https://site.test/image'));
    expect(empty.status).toBe(404);
    expect(empty.headers.get('cache-control')).toBe('private, no-store');
  });
  it('changes the content version when a source changes and keeps originals available without immutable caching', async () => {
    const { asset, fixture, resolved } = await bitmap();
    const original = await imageResponse(asset, 'photo.png', new Request('https://site.test/image'));
    expect(original.headers.get('content-type')).toBe('image/png');
    expect(original.headers.get('cache-control')).not.toContain('immutable');
    expect((await original.arrayBuffer()).byteLength).toBeGreaterThan(0);
    await fixture.put(
      'articles/pictures/photo.png',
      await sharp({ create: { width: 32, height: 16, channels: 3, background: '#fff' } })
        .png()
        .toBuffer()
    );
    const updated = (await resolveDocumentImage(asset, 'photo.png'))!;
    expect(updated.src).not.toBe(resolved.src);
    const response = await imageResponse(
      asset,
      'photo.png',
      new Request('https://site.test' + sizedImage(updated.src, 480))
    );
    expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width).toBe(32);
  });
  it('passes animated GIF bytes through and keeps authenticated variants private', async () => {
    const { fixture, asset } = await bitmap();
    const frames = Buffer.alloc(8 * 16 * 3, 100);
    frames.fill(200, 8 * 8 * 3);
    const gif = await sharp(frames, {
      raw: { width: 8, height: 16, channels: 3, pageHeight: 8 }
    })
      .gif({ delay: [100, 200], loop: 0 })
      .toBuffer();
    expect((await sharp(gif, { animated: true }).metadata()).pages).toBe(2);
    await fixture.put('articles/pictures/motion.gif', gif);
    const image = (await resolveDocumentImage(asset, 'motion.gif'))!;
    const response = await imageResponse(asset, 'motion.gif', new Request('https://site.test' + image.src + '&w=480'));
    expect(response.headers.get('content-type')).toBe('image/gif');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(gif);
    const privateResponse = await imageResponse(asset, 'photo.png', new Request('https://site.test/image?w=480'), true);
    expect(privateResponse.headers.get('cache-control')).toBe('private, no-store');
    await privateResponse.arrayBuffer();
  });
  it('rejects invalid and excessive-pixel sources before decoding or caching a variant', async () => {
    const { fixture, asset } = await bitmap();
    await fixture.put('articles/pictures/invalid.png', '<svg/>');
    await fixture.put(
      'articles/pictures/large.png',
      await sharp({ create: { width: 4000, height: 4000, channels: 3, background: '#fff' } })
        .png()
        .toBuffer()
    );
    expect(4000 * 4000).toBeGreaterThan(MAX_IMAGE_PIXELS);
    for (const file of ['invalid.png', 'large.png']) {
      const response = await imageResponse(asset, file, new Request('https://site.test/image?w=480'));
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).not.toContain('immutable');
    }
  });
});

describe('encoded image memory budgets', () => {
  it('evicts by both bytes and entry count, promotes hits, and ignores oversized values', () => {
    const cache = new ByteCache<string>(12, 2);
    cache.set('a', 'a', 5);
    cache.set('b', 'b', 5);
    expect(cache.get('a')).toBe('a');
    cache.set('c', 'c', 5);
    expect(cache.get('b')).toBeUndefined();
    expect(cache.bytes).toBe(10);
    expect(cache.set('huge', 'huge', 13)).toBe(false);
    expect(cache.size).toBe(2);
    cache.set('a', 'new', 10);
    expect(cache.size).toBe(1);
    expect(cache.bytes).toBe(10);
    expect(IMAGE_CACHE_BYTES).toBe(12 * 1024 * 1024);
  });
});

it('shares responsive versioned URLs and eager row policy across cards and reading pages', () => {
  const src = '/content-assets/articles/story/cover.jpg?v=' + 'a'.repeat(24);
  expect(sizedImage(src, 480)).toBe(src + '&w=480');
  expect(imageSrcset(src)).toContain(src + '&w=1200 1200w');
  for (const other of ['/clippings-assets/saved/a.gif?v=abc', 'https://example.com/a.jpg']) {
    expect(sizedImage(other, 480)).toBe(other);
    expect(imageSrcset(other)).toBeUndefined();
  }
  expect([0, 1, 2, 3].map((index) => coverLoading(index))).toEqual(['eager', 'eager', 'lazy', 'lazy']);
  expect(coverLoading(0, 0)).toBe('lazy');
});
