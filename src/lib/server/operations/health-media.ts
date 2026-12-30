import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { MAX_SERVED_IMAGE_BYTES } from '../content/image-processing.js';

/** Reject every linked component and mount boundary; never turn a content URL into an absolute path. */
export async function healthFile(base: string, raw: string, device: number): Promise<string | null> {
  let name: string;
  try {
    name = decodeURIComponent(raw.startsWith('./') ? raw.slice(2) : raw);
  } catch {
    return null;
  }
  if (!name || /[\\%?#:\u0000-\u001f\u007f]/.test(name)) return null;
  const parts = name.split('/');
  if (parts.some((part) => !part || /^[._]/.test(part))) return null;
  try {
    if ((await realpath(base)) !== base) return null;
    let path = base;
    for (let n = 0; n < parts.length; n++) {
      path = resolve(path, parts[n]);
      const info = await lstat(path);
      if (info.isSymbolicLink() || info.dev !== device || (n < parts.length - 1 ? !info.isDirectory() : !info.isFile()))
        return null;
    }
    return path;
  } catch {
    return null;
  }
}

export async function walkHealthFiles(root: string, directories: string[], device: number) {
  const files: { path: string; bytes: number }[] = [];
  let entries = 0;
  async function walk(directory: string, depth: number) {
    if (++entries > 20000 || depth > 48 || (await realpath(directory)) !== directory)
      throw new Error('扫描预算超限或目录已变更');
    for (const name of (await readdir(directory)).sort()) {
      if (/^[._]/.test(name)) continue;
      const path = resolve(directory, name),
        info = await lstat(path);
      if (++entries > 20000) throw new Error('扫描预算超限');
      if (info.isSymbolicLink() || info.dev !== device) continue;
      if (info.isDirectory()) await walk(path, depth + 1);
      else if (info.isFile()) files.push({ path, bytes: info.size });
    }
  }
  for (const directory of directories) {
    const path = resolve(root, directory),
      info = await lstat(path);
    if (info.isDirectory() && !info.isSymbolicLink() && info.dev === device) await walk(path, 0);
  }
  return files;
}

export async function inspectHealthBitmap(path: string, device: number) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await handle.stat();
    async function unchanged() {
      for (const current of [await handle.stat(), await lstat(path)]) {
        if (
          !current.isFile() ||
          current.dev !== device ||
          before.ino !== current.ino ||
          before.size !== current.size ||
          before.mtimeMs !== current.mtimeMs ||
          before.ctimeMs !== current.ctimeMs
        )
          throw new Error('资源已变更');
      }
      if ((await realpath(path)) !== path) throw new Error('资源已变更');
    }
    await unchanged();
    // Metadata never decodes pixels. Most images need only this bounded header, regardless of file size.
    let body = Buffer.alloc(Math.min(before.size, 256 * 1024)),
      offset = 0;
    for (;;) {
      while (offset < body.length) {
        const { bytesRead } = await handle.read(body, offset, body.length - offset, offset);
        if (!bytesRead) throw new Error('资源已变更');
        offset += bytesRead;
      }
      await unchanged();
      let meta: Metadata;
      try {
        meta = await sharp(body, { limitInputPixels: false }).metadata();
        // A truncated GIF can parse successfully while silently omitting the remaining frames.
        if (meta.format === 'gif' && body.length < before.size) throw new Error('位图帧信息不完整');
      } catch (error) {
        await unchanged();
        if (before.size > MAX_SERVED_IMAGE_BYTES || body.length === before.size) throw error;
        const next = Buffer.alloc(Math.min(before.size, body.length * 2));
        body.copy(next);
        body = next;
        continue;
      }
      await unchanged();
      if (!meta.width || !meta.height || !['jpeg', 'png', 'webp', 'gif', 'avif', 'heif'].includes(meta.format ?? ''))
        throw new Error('无效位图');
      const rotate = meta.orientation && meta.orientation >= 5,
        height = meta.pageHeight ?? meta.height,
        pages = meta.pages ?? 1;
      return {
        width: rotate ? height : meta.width,
        height: rotate ? meta.width : height,
        pages,
        pixels: height * meta.width * pages
      };
    }
  } finally {
    await handle.close();
  }
}

export const contentRelative = (root: string, path: string) => relative(root, path).split(sep).join('/');
