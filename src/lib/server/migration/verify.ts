import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { resolve, extname, relative, sep } from 'node:path';
import sharp from 'sharp';
import { ContentStore } from '../content/store.js';
import { ClippingFsStore } from '../clippings/fs-store.js';
import { bitmapTypes, prepareImageResolver } from '../content/assets.js';
import { splitFrontmatter, parseFrontmatter, validSlug } from '../content/frontmatter.js';
import { publicPaths, type PublicType } from '../../content/public.js';
import { readMarkdownFile } from '../content/files.js';
import { renderMarkdown } from '../markdown/render.js';
import { sha256, type MigrationReport } from './export.js';
export type VerificationResult = {
  ok: boolean;
  errors: string[];
  counts: { published: number; drafts: number; clippings: number; images: number; markdown: number };
};
const legacy = /media:|\/media\/(?:public|private)\/|img\.20031224\.xyz/i;
async function checkedPath(root: string, relative: string): Promise<string> {
  if (
    !relative ||
    relative.startsWith('/') ||
    /[\\\0]/.test(relative) ||
    relative.split('/').some((part) => part === '..' || part.startsWith('.'))
  )
    throw new Error('报告含无效路径');
  const base = await realpath(root),
    path = await realpath(resolve(base, relative));
  if (!path.startsWith(base + sep)) throw new Error('报告路径逃逸');
  return path;
}
export type VerifyContentTreeOptions = {
  allowDraftErrors?: boolean;
};
export async function verifyContentTree(
  root: string,
  options: VerifyContentTreeOptions = {}
): Promise<VerificationResult> {
  root = await realpath(resolve(root));
  const errors: string[] = [],
    markdown: string[] = [],
    images: string[] = [];
  const walk = async (directory: string): Promise<void> => {
    for (const name of await readdir(directory)) {
      if (/^[._]/.test(name)) continue;
      const path = resolve(directory, name),
        info = await lstat(path);
      if (info.isSymbolicLink()) {
        errors.push(`${path}: 不支持目录内符号链接`);
        continue;
      }
      if (info.isDirectory()) await walk(path);
      else if (name.endsWith('.md')) markdown.push(path);
      else if (Object.hasOwn(bitmapTypes, extname(name).toLowerCase())) images.push(path);
      else if (/\.svg$/i.test(name)) errors.push(`${path}: 禁止 SVG`);
      else if (name.endsWith('.json') && name !== 'migration-report.json') {
        if (legacy.test(await readFile(path, 'utf8'))) errors.push(`${path}: 残留旧图床引用`);
      }
    }
  };
  try {
    await walk(root);
  } catch (error) {
    errors.push(String(error));
  }
  for (const path of markdown)
    try {
      const source = await readMarkdownFile(path);
      if (legacy.test(source)) errors.push(`${path}: 残留旧图床引用`);
      const { attributes, body } = splitFrontmatter(source);
      const isDraftFile = attributes.draft === true || relative(root, path).startsWith(`unpublished-draft-diffs${sep}`);
      const parts = relative(root, path).split(sep);
      if (parts[0] === 'unpublished-draft-diffs') parts.shift();
      const type = (Object.keys(publicPaths) as PublicType[]).find((type) => publicPaths[type] === parts[0]);
      const slug = parts.length === 2 ? parts[1].replace(/\.md$/, '') : parts[1];
      if (
        (!type && parts[0] !== 'clippings') ||
        !validSlug(slug ?? '') ||
        !(parts.length === 2 || (parts.length === 3 && parts[2] === 'index.md'))
      )
        throw new Error('Markdown 不符合内容目录结构');
      if (options.allowDraftErrors && isDraftFile) continue;
      if (type) parseFrontmatter(source, type);
      const bundle = path.endsWith(`${sep}index.md`),
        directory = resolve(path, '..');
      const resolveImage = await prepareImageResolver(
        { directory, bundle, slug: 'verification' },
        body,
        typeof attributes.cover === 'string' ? [attributes.cover] : []
      );
      const rendered = await renderMarkdown(body, { resolveImage });
      if (rendered.unresolved.length) errors.push(`${path}: 未解析图片 ${rendered.unresolved.join(', ')}`);
      if (typeof attributes.cover === 'string' && !resolveImage(attributes.cover)) errors.push(`${path}: 未解析封面`);
    } catch (error) {
      errors.push(`${path}: ${String(error)}`);
    }
  for (const path of images)
    try {
      const metadata = await sharp(path).metadata();
      if (!metadata.width || !metadata.height) throw new Error('无有效宽高');
      await sharp(path).stats();
    } catch (error) {
      errors.push(`${path}: ${String(error)}`);
    }
  const [snapshot, clippings] = await Promise.all([
    new ContentStore(root, { debounceMs: 0 }).getSnapshot(),
    new ClippingFsStore(root, { debounceMs: 0 }).getSnapshot()
  ]);
  errors.push(...[...snapshot.warnings, ...clippings.warnings].map((warning) => `${warning.path}: ${warning.message}`));
  return {
    ok: !errors.length,
    errors,
    counts: {
      published: snapshot.documents.length,
      drafts: snapshot.drafts,
      clippings: clippings.documents.length,
      images: images.length,
      markdown: markdown.length
    }
  };
}
export async function verifyExport(root: string, unreferencedRoot?: string): Promise<VerificationResult> {
  const result = await verifyContentTree(root);
  const errors = result.errors;
  try {
    const report = JSON.parse(await readFile(resolve(root, 'migration-report.json'), 'utf8')) as MigrationReport;
    if (report.format !== 1) throw new Error('不支持的迁出报告格式');
    const expected = report.counts;
    if (
      result.counts.published !== expected.published ||
      result.counts.drafts !== expected.drafts ||
      result.counts.clippings !== expected.clippings ||
      expected.content !== expected.published + expected.drafts ||
      report.documents.length !== expected.content ||
      report.clippings.length !== expected.clippings ||
      result.counts.markdown !== expected.content + expected.clippings + expected.unpublishedDraftDiffs
    )
      errors.push('导出文档数量不匹配');
    const mediaKeys = new Set(report.media.map((media) => media.key));
    if (
      report.media.length !== expected.media ||
      mediaKeys.size !== expected.media ||
      report.media.some((media) => (media.referenced ? !media.paths.length : !media.paths.length && !media.error))
    )
      errors.push('媒体清点未达 100%');
    for (const document of [...report.documents, ...report.clippings]) await checkedPath(root, document.path);
    if (result.counts.images !== report.images.filter((image) => image.root === 'content').length)
      errors.push('本地图片清单数量不匹配');
    for (const image of report.images) {
      const base = image.root === 'content' ? root : (unreferencedRoot ?? report.unreferencedRoot);
      const path = await checkedPath(base, image.path);
      const bytes = await readFile(path);
      if (sha256(bytes) !== image.sha256 || bytes.length !== image.bytes)
        errors.push(`${image.path}: SHA-256 或字节数不匹配`);
      const metadata = await sharp(bytes).metadata();
      if (!metadata.width || !metadata.height) errors.push(`${image.path}: 无有效宽高`);
      await sharp(bytes).stats();
    }
    const orphanBase = unreferencedRoot ?? report.unreferencedRoot;
    const orphanImages = (await readdir(orphanBase)).filter((name) =>
      Object.hasOwn(bitmapTypes, extname(name).toLowerCase())
    );
    if (orphanImages.length !== report.media.filter((media) => !media.referenced && !media.error).length)
      errors.push('孤立媒体数量不匹配');
  } catch (error) {
    errors.push(String(error));
  }
  return { ...result, ok: !errors.length, errors };
}
