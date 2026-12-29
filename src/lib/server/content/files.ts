import { lstat, readdir, open, readlink, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { validSlug, maxDocumentBytes } from './frontmatter.js';

export type ContentWarning = { path: string; message: string };
export type MarkdownFile = { slug: string; path: string; directory: string; bundle: boolean; mtime: Date };
export function freezeSnapshot<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freezeSnapshot(item);
    Object.freeze(value);
  }
  return value;
}
export async function rootIdentity(root: string): Promise<string> {
  const info = await lstat(root, { bigint: true });
  const target = info.isSymbolicLink() ? await readlink(root) : '';
  return `${info.dev}:${info.ino}:${info.mtimeNs}:${info.ctimeNs}:${target}:${await realpath(root)}`;
}
export async function readMarkdownFile(path: string): Promise<string> {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxDocumentBytes) throw new Error('文档须为不超过 1 MiB 的普通文件');
    const body = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < body.length) {
      const { bytesRead } = await handle.read(body, offset, body.length - offset, offset);
      if (!bytesRead) throw new Error('文档已变更');
      offset += bytesRead;
    }
    const after = await handle.stat();
    if (info.size !== after.size || info.mtimeMs !== after.mtimeMs || info.ctimeMs !== after.ctimeMs)
      throw new Error('文档已变更');
    return body.toString('utf8');
  } finally {
    await handle.close();
  }
}
export async function scanContentDirectories(root: string, directories: readonly string[]) {
  const physicalRoot = await realpath(root);
  const warnings: ContentWarning[] = [];
  const parts: string[] = [];
  const files: Record<string, MarkdownFile[]> = Object.create(null);
  const present: string[] = [];
  const fingerprint = async (path: string): Promise<void> => {
    const info = await lstat(path, { bigint: true });
    parts.push(`${path}:${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`);
    if (info.isSymbolicLink()) {
      parts.push(await readlink(path));
      warnings.push({ path, message: '忽略目录内符号链接' });
    } else if (info.isDirectory()) {
      for (const name of (await readdir(path)).sort()) if (!/^[._]/.test(name)) await fingerprint(resolve(path, name));
    }
  };
  for (const directory of directories) {
    const base = resolve(physicalRoot, directory);
    files[directory] = [];
    try {
      await lstat(base);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        parts.push(`${directory}:absent`);
        continue;
      }
      throw error;
    }
    if (!(await lstat(base)).isDirectory()) throw new Error(`内容目录不可读：${directory}`);
    present.push(directory);
    await fingerprint(base);
    const found = new Map<string, MarkdownFile>();
    for (const name of (await readdir(base)).sort()) {
      if (/^[._]/.test(name)) continue;
      const path = resolve(base, name);
      const info = await lstat(path);
      if (info.isSymbolicLink()) continue;
      const bundle = info.isDirectory();
      if (bundle && name === 'assets') continue;
      if (!bundle && (!info.isFile() || !name.endsWith('.md'))) continue;
      const slug = bundle ? name : name.slice(0, -3);
      if (!validSlug(slug)) {
        warnings.push({ path, message: '无效 slug，已跳过' });
        continue;
      }
      const markdown = bundle ? resolve(path, 'index.md') : path;
      let metadata;
      try {
        metadata = await lstat(markdown);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        warnings.push({ path: markdown, message: '文件不可读' });
        continue;
      }
      if (!metadata.isFile()) {
        warnings.push({ path: markdown, message: 'Markdown 不是普通文件' });
        continue;
      }
      const entry = { slug, path: markdown, directory: bundle ? path : base, bundle, mtime: metadata.mtime };
      const existing = found.get(slug);
      if (existing) {
        warnings.push({ path: markdown, message: `同名文档冲突：${slug}，目录优先` });
        if (bundle) found.set(slug, entry);
      } else found.set(slug, entry);
    }
    files[directory] = [...found.values()];
  }
  return {
    physicalRoot,
    files,
    warnings,
    present,
    fingerprint: createHash('sha256').update(parts.join('\n')).digest('hex')
  };
}
