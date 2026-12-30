import { randomBytes } from 'node:crypto';
import { lstat, open, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import { fileContentFixture } from '../helpers/file-content';
import { MAX_SERVED_IMAGE_BYTES } from '../../src/lib/server/content/image-processing';
import { inspectHealthBitmap } from '../../src/lib/server/operations/health-media';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual, open: vi.fn(actual.open) };
});
afterEach(() => vi.restoreAllMocks());

const headerBytes = 256 * 1024;
async function bitmap(source: Buffer, bytes = source.length) {
  const fixture = await fileContentFixture();
  await fixture.put('image', source);
  const path = resolve(fixture.root, 'image');
  const handle = await open(path, 'r+');
  await handle.truncate(bytes);
  const originalRead = handle.read;
  const reads: number[] = [];
  const read = vi.spyOn(handle, 'read').mockImplementation(async (...args: any[]) => {
    const result = await Reflect.apply(originalRead, handle, args);
    reads.push(result.bytesRead);
    return result;
  });
  const close = vi.spyOn(handle, 'close');
  vi.mocked(open).mockResolvedValueOnce(handle);
  return { path, handle, read, reads, originalRead, close, device: (await lstat(path)).dev };
}

async function delayedJpeg() {
  const image = await sharp({ create: { width: 32, height: 16, channels: 3, background: '#abc' } })
    .jpeg()
    .toBuffer();
  // Valid JPEG comments place the frame dimensions beyond the initial probe.
  const comment = Buffer.alloc(60 * 1024, 97);
  comment[0] = 0xff;
  comment[1] = 0xfe;
  comment.writeUInt16BE(comment.length - 2, 2);
  return Buffer.concat([image.subarray(0, 2), ...Array<Buffer>(6).fill(comment), image.subarray(2)]);
}

it('reads only a bounded header for a valid bitmap larger than two MiB', async () => {
  const width = 1024,
    height = 768;
  const source = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
    .png({ compressionLevel: 0 })
    .toBuffer();
  expect(source.length).toBeGreaterThan(2 * 1024 * 1024);
  const file = await bitmap(source);
  expect(await inspectHealthBitmap(file.path, file.device)).toMatchObject({ width, height, pixels: width * height });
  expect(file.reads.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThanOrEqual(headerBytes);
  expect(file.close).toHaveBeenCalledOnce();
});

it('progressively extends an insufficient JPEG header instead of reading the whole file first', async () => {
  const source = await delayedJpeg();
  await expect(sharp(source.subarray(0, headerBytes)).metadata()).rejects.toThrow();
  const file = await bitmap(source);
  expect(await inspectHealthBitmap(file.path, file.device)).toMatchObject({ width: 32, height: 16, pixels: 512 });
  expect(file.reads[0]).toBe(headerBytes);
  expect(file.reads.length).toBeGreaterThan(1);
});

it('allows a bounded fallback at exactly the public file size limit', async () => {
  const file = await bitmap(await delayedJpeg(), MAX_SERVED_IMAGE_BYTES);
  expect(await inspectHealthBitmap(file.path, file.device)).toMatchObject({ width: 32, height: 16 });
  expect(file.reads[0]).toBe(headerBytes);
  const readBytes = file.reads.reduce((sum, bytes) => sum + bytes, 0);
  expect(readBytes).toBeGreaterThan(headerBytes);
  expect(readBytes).toBeLessThan(MAX_SERVED_IMAGE_BYTES);
});

it('never extends an insufficient header above the public file size limit and closes the handle', async () => {
  const file = await bitmap(await delayedJpeg(), MAX_SERVED_IMAGE_BYTES + 1);
  await expect(inspectHealthBitmap(file.path, file.device)).rejects.toThrow();
  expect(file.reads.reduce((sum, bytes) => sum + bytes, 0)).toBe(headerBytes);
  expect(file.close).toHaveBeenCalledOnce();
});

it('preserves the full animation frame count when a partial GIF also has readable metadata', async () => {
  const width = 256,
    height = 256,
    pages = 5;
  const source = await sharp(randomBytes(width * height * pages * 3), {
    raw: { width, height: height * pages, channels: 3, pageHeight: height }
  })
    .gif({ delay: Array<number>(pages).fill(100), loop: 0 })
    .toBuffer();
  expect(source.length).toBeGreaterThan(headerBytes);
  expect((await sharp(source.subarray(0, headerBytes)).metadata()).pages).toBeLessThan(pages);
  const file = await bitmap(source);
  expect(await inspectHealthBitmap(file.path, file.device)).toMatchObject({
    width,
    height,
    pixels: width * height * pages
  });
  expect(file.reads[0]).toBe(headerBytes);
});

it('rejects a pathname replaced during a probe rather than returning metadata for the old inode', async () => {
  const source = await delayedJpeg();
  const file = await bitmap(source);
  file.read.mockImplementationOnce(async (...args: any[]) => {
    const result = await Reflect.apply(file.originalRead, file.handle, args);
    await rename(file.path, file.path + '.previous');
    const replacement = await open(file.path, 'wx');
    await replacement.writeFile(source);
    await replacement.close();
    return result;
  });
  await expect(inspectHealthBitmap(file.path, file.device)).rejects.toThrow('资源已变更');
  expect(file.close).toHaveBeenCalledOnce();
});
