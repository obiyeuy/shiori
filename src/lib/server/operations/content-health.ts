import { lstat, readdir, realpath } from 'node:fs/promises';
import { extname, relative, resolve } from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { visit } from 'unist-util-visit';
import type { Root } from 'mdast';
import { publicPaths, type PublicType } from '../../content/public.js';
import {
  assetPath,
  bitmapTypes,
  discoverCover,
  MAX_SERVED_IMAGE_BYTES,
  type AssetDocument
} from '../content/assets.js';
import { parseFrontmatter } from '../content/frontmatter.js';
import { readMarkdownFile, scanContentDirectories } from '../content/files.js';

export const LARGE_IMAGE_WARNING_BYTES = 24 * 1024 * 1024;
export type HealthIssueKind =
  'drafts' | 'scheduled' | 'missingSummary' | 'missingTags' | 'missingCover' | 'largeImages' | 'brokenImages';
export type HealthIssue = { path: string; detail: string };
export type ContentHealth = {
  checkedAt: string;
  available: boolean;
  scanned: number;
  counts: Record<HealthIssueKind, number>;
  issues: Record<HealthIssueKind, HealthIssue[]>;
  warnings: string[];
};

/** Parse only image references, including used reference definitions; never request remote images. */
export function localImageReferences(markdown: string): string[] {
  const tree = unified().use(remarkParse).parse(markdown) as Root;
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (node) => {
    definitions.set(node.identifier.toLowerCase(), node.url);
  });
  const urls = new Set<string>();
  visit(tree, (node) => {
    const url =
      node.type === 'image'
        ? node.url
        : node.type === 'imageReference'
          ? definitions.get(node.identifier.toLowerCase())
          : undefined;
    if (url && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) urls.add(url);
  });
  return [...urls];
}

export async function getContentHealth(
  root = process.env.CONTENT_ROOT ?? './site-content',
  now = new Date()
): Promise<ContentHealth> {
  const kinds: HealthIssueKind[] = [
    'drafts',
    'scheduled',
    'missingSummary',
    'missingTags',
    'missingCover',
    'largeImages',
    'brokenImages'
  ];
  const result: ContentHealth = {
    checkedAt: now.toISOString(),
    available: true,
    scanned: 0,
    counts: Object.fromEntries(kinds.map((kind) => [kind, 0])) as ContentHealth['counts'],
    issues: Object.fromEntries(kinds.map((kind) => [kind, [] as HealthIssue[]])) as ContentHealth['issues'],
    warnings: []
  };
  const warn = (message: string) => {
    if (result.warnings.length < 20) result.warnings.push(message);
  };
  const add = (kind: HealthIssueKind, path: string, detail: string) => {
    result.counts[kind]++;
    if (result.issues[kind].length < 10) result.issues[kind].push({ path, detail });
  };
  try {
    const scan = await scanContentDirectories(resolve(root), Object.values(publicPaths));
    for (const warning of scan.warnings) warn(`${relative(scan.physicalRoot, warning.path)}：${warning.message}`);
    for (const type of Object.keys(publicPaths) as PublicType[]) {
      for (const file of scan.files[publicPaths[type]]) {
        const path = relative(scan.physicalRoot, file.path);
        try {
          const { attributes, body } = parseFrontmatter(await readMarkdownFile(file.path), type);
          result.scanned++;
          if (attributes.draft) add('drafts', path, '标记为草稿');
          // A draft with a future date is counted in both independent checks.
          if (attributes.date && Date.parse(attributes.date) > now.getTime()) add('scheduled', path, attributes.date);
          const asset: AssetDocument = { directory: file.directory, bundle: file.bundle, slug: file.slug, type };
          const cover = attributes.cover?.trim() || (await discoverCover(asset));
          if (type === 'article') {
            if (!attributes.summary?.trim()) add('missingSummary', path, '未填写文章摘要（公开页面会自动摘录正文）');
            if (!attributes.tags.length) add('missingTags', path, '未设置文章标签');
            if (!cover) add('missingCover', path, '未设置封面，也未找到约定的 cover 图片');
          }
          const urls = new Set(localImageReferences(body));
          if (cover && !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(cover)) urls.add(cover);
          for (const url of urls) if (!(await assetPath(asset, url))) add('brokenImages', path, url);
        } catch {
          warn(`${path}：无法读取或解析，未计入完整统计`);
        }
      }
    }
    const device = (await lstat(scan.physicalRoot)).dev;
    async function inspectImages(directory: string): Promise<void> {
      if ((await realpath(directory)) !== directory) throw new Error('内容目录已变更');
      for (const name of (await readdir(directory)).sort()) {
        if (/^[._]/.test(name)) continue;
        const path = resolve(directory, name);
        const info = await lstat(path);
        if (info.isSymbolicLink() || info.dev !== device) continue;
        if (info.isDirectory()) await inspectImages(path);
        else if (
          info.isFile() &&
          Object.hasOwn(bitmapTypes, extname(name).toLowerCase()) &&
          info.size >= LARGE_IMAGE_WARNING_BYTES
        ) {
          add(
            'largeImages',
            relative(scan.physicalRoot, path),
            `${(info.size / 1024 / 1024).toFixed(2)} MiB · ${info.size > MAX_SERVED_IMAGE_BYTES ? '超过 25 MiB，无法公开读取' : '接近 25 MiB 上限'}`
          );
        }
      }
    }
    for (const directory of scan.present) {
      const path = resolve(scan.physicalRoot, directory);
      // scanContentDirectories already rejects linked top-level directories.
      const info = await lstat(path);
      if (info.isDirectory() && !info.isSymbolicLink() && info.dev === device) await inspectImages(path);
    }
  } catch {
    result.available = false;
    warn('内容目录暂不可读，当前体检未完成。');
  }
  return result;
}
