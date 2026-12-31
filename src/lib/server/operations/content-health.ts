import { lstat, realpath } from 'node:fs/promises';
import { dirname, extname, posix, resolve } from 'node:path';
import { publicPaths, type PublicType } from '../../content/public.js';
import { bitmapTypes, discoverCover, type AssetDocument } from '../content/assets.js';
import { MAX_IMAGE_PIXELS, MAX_SERVED_IMAGE_BYTES, MAX_TRANSFORM_INPUT } from '../content/image-processing.js';
import { parseFrontmatter, splitFrontmatter, type ContentFrontmatter } from '../content/frontmatter.js';
import { readMarkdownFile, scanContentDirectories, type MarkdownFile } from '../content/files.js';
import { healthReferences, isRemoteReference } from './health-references.js';
import { contentRelative, healthFile, inspectHealthBitmap, walkHealthFiles } from './health-media.js';

export const LARGE_IMAGE_WARNING_BYTES = 2 * 1024 * 1024;
export const HIGH_PIXEL_WARNING_PIXELS = 4_000_000;
export type HealthIssueKind =
  | 'drafts'
  | 'scheduled'
  | 'missingSummary'
  | 'missingTags'
  | 'missingCover'
  | 'missingDraft'
  | 'largeImages'
  | 'brokenImages'
  | 'invalidImages'
  | 'orphanAssets'
  | 'brokenLinks';
export const healthIssueKinds: HealthIssueKind[] = [
  'drafts',
  'scheduled',
  'missingSummary',
  'missingTags',
  'missingCover',
  'missingDraft',
  'largeImages',
  'brokenImages',
  'invalidImages',
  'orphanAssets',
  'brokenLinks'
];
export type HealthIssue = {
  path: string;
  detail: string;
  bytes?: number;
  width?: number;
  height?: number;
  suggestedWidth?: number;
};
export type ContentHealth = {
  checkedAt: string;
  available: boolean;
  scanned: number;
  scannedAssets: number;
  counts: Record<HealthIssueKind, number>;
  issues: Record<HealthIssueKind, HealthIssue[]>;
  warnings: string[];
};
export const localImageReferences = (markdown: string) => healthReferences(markdown).images;
type HealthDocument = {
  file: MarkdownFile;
  path: string;
  route: string;
  attributes: ContentFrontmatter;
  refs: ReturnType<typeof healthReferences>;
  public: boolean;
};
class HealthScanLimit extends Error {}
const scans = new Map<string, Promise<ContentHealth>>();

/** Concurrent refreshes share a single read-only scan; results never enter the public content snapshot. */
export function getContentHealth(
  root = process.env.CONTENT_ROOT ?? './site-content',
  now?: Date,
  staticRoot = './static'
): Promise<ContentHealth> {
  const activeKey = JSON.stringify([resolve(root), now?.toISOString() ?? 'current', resolve(staticRoot)]);
  const existing = scans.get(activeKey);
  if (existing) return existing;
  const work = scanHealth(root, now ?? new Date(), staticRoot).finally(() => scans.delete(activeKey));
  scans.set(activeKey, work);
  return work;
}

async function scanHealth(root: string, now: Date, staticRoot: string): Promise<ContentHealth> {
  const result: ContentHealth = {
    checkedAt: now.toISOString(),
    available: true,
    scanned: 0,
    scannedAssets: 0,
    counts: Object.fromEntries(healthIssueKinds.map((kind) => [kind, 0])) as ContentHealth['counts'],
    issues: Object.fromEntries(healthIssueKinds.map((kind) => [kind, [] as HealthIssue[]])) as ContentHealth['issues'],
    warnings: []
  };
  const warn = (message: string) => {
    if (result.warnings.length < 20) result.warnings.push(message);
  };
  const add = (kind: HealthIssueKind, path: string, detail: string, metadata: Partial<HealthIssue> = {}) => {
    result.counts[kind]++;
    if (result.issues[kind].length < 10) result.issues[kind].push({ path, detail: detail.slice(0, 600), ...metadata });
  };
  const hiddenRoots = new Set([resolve(root), resolve(staticRoot)]);
  // Display only site-relative references; query strings and filesystem-looking absolute paths stay private.
  const label = (raw: string) => {
    let text: string;
    try {
      text = decodeURIComponent(raw.split('?', 1)[0]).split('?', 1)[0];
    } catch {
      return '无效本地引用';
    }
    return [...hiddenRoots].some((path) => text.includes(path)) ||
      /[\\%\u0000-\u001f\u007f]/.test(text) ||
      /^(?:[a-z]:|file:)/i.test(text) ||
      text.split('/').includes('..') ||
      (text.startsWith('/') &&
        !/^\/(?:articles|notes|projects|moments|tools|resources|content-assets|clippings-assets|clippings|images)(?:\/|$)/.test(
          text
        ))
      ? '无效本地引用（绝对路径已隐藏）'
      : text.slice(0, 300);
  };
  try {
    const scan = await scanContentDirectories(resolve(root), [...Object.values(publicPaths), 'clippings'], {
      maxEntries: 20000,
      maxDepth: 48
    });
    const device = (await lstat(scan.physicalRoot)).dev;
    hiddenRoots.add(scan.physicalRoot);
    for (const warning of scan.warnings)
      warn(`${contentRelative(scan.physicalRoot, warning.path)}：${warning.message}`);
    const documents: HealthDocument[] = [],
      canonicalRoutes = new Map<string, HealthDocument>(),
      sourcePaths = new Map<string, HealthDocument>();
    let referencesComplete = !scan.warnings.some(
      (warning) => warning.path.endsWith('.md') || /slug|冲突/.test(warning.message)
    );
    if (!referencesComplete) {
      result.available = false;
      warn('部分正文被跳过，引用统计不完整；本次不判定孤儿资源。');
    }
    let sourceBytes = 0,
      references = 0;
    for (const directory of [...Object.values(publicPaths), 'clippings']) {
      const type = (Object.keys(publicPaths) as PublicType[]).find((type) => publicPaths[type] === directory);
      for (const file of scan.files[directory]) {
        const path = contentRelative(scan.physicalRoot, file.path);
        try {
          if ((await healthFile(scan.physicalRoot, path, device)) !== file.path) throw new Error('正文路径已变更');
          const source = await readMarkdownFile(file.path);
          if ((await healthFile(scan.physicalRoot, path, device)) !== file.path) throw new Error('正文路径已变更');
          sourceBytes += Buffer.byteLength(source);
          if (sourceBytes > 32 * 1024 * 1024) throw new HealthScanLimit('正文总量超过体检预算');
          const raw = splitFrontmatter(source);
          // Clipping frontmatter has its own fields; it is never added to public routes or metadata checks.
          const parsed = type
            ? parseFrontmatter(source, type)
            : {
                body: raw.body,
                attributes: {
                  title: typeof raw.attributes.title === 'string' ? raw.attributes.title : undefined,
                  cover: typeof raw.attributes.cover === 'string' ? raw.attributes.cover : undefined,
                  draft: false,
                  featured: false,
                  tags: [],
                  related: [],
                  aliases: []
                } as ContentFrontmatter
              };
          const { attributes, body } = parsed;
          result.scanned++;
          if (type) {
            if (attributes.draft) add('drafts', path, '标记为草稿');
            if (attributes.date && Date.parse(attributes.date) > now.getTime()) add('scheduled', path, attributes.date);
            if (!Object.hasOwn(raw.attributes, 'draft'))
              add('missingDraft', path, '未显式填写 draft；默认按 false 处理，请确认是否允许公开发布。');
          }
          const asset: AssetDocument = { directory: file.directory, bundle: file.bundle, slug: file.slug, type };
          const cover = attributes.cover?.trim() || (await discoverCover(asset));
          if (type === 'article') {
            if (!attributes.summary?.trim()) add('missingSummary', path, '未填写文章摘要（公开页面会自动摘录正文）');
            if (!attributes.tags.length) add('missingTags', path, '未设置文章标签');
            if (!cover) add('missingCover', path, '未设置封面，也未找到约定的 cover 图片');
          }
          const refs = healthReferences(body, attributes.title);
          if (cover && !isRemoteReference(cover) && !refs.images.includes(cover)) refs.images.push(cover);
          references += refs.images.length + refs.links.length + refs.anchors.size;
          if (references > 20000) throw new HealthScanLimit('引用总量超过体检预算');
          const document: HealthDocument = {
            file,
            path,
            route: `/${directory}/${file.slug}`,
            attributes,
            refs,
            public: !!type && !attributes.draft && (!attributes.date || Date.parse(attributes.date) <= now.getTime())
          };
          documents.push(document);
          sourcePaths.set(path, document);
          canonicalRoutes.set(document.route, document);
        } catch (error) {
          if (error instanceof HealthScanLimit) throw error;
          result.available = false;
          referencesComplete = false;
          warn(`${path}：无法读取或解析，未计入完整统计；本次不判定孤儿资源`);
        }
      }
    }
    const routes = new Map(canonicalRoutes);
    for (const doc of documents)
      for (const alias of doc.attributes.aliases) {
        const route = `/${doc.route.split('/')[1]}/${alias}`;
        if (!routes.has(route)) routes.set(route, doc);
      }
    const referenced = new Set<string>(),
      staticFiles = new Set<string>();
    let staticBase: string | undefined,
      staticDevice = 0;
    try {
      staticBase = await realpath(staticRoot);
      hiddenRoots.add(staticBase);
      staticDevice = (await lstat(staticBase)).dev;
    } catch {
      /* absent static directory is checked only when referenced */
    }
    async function resolveMedia(doc: HealthDocument, raw: string, image = false) {
      raw = raw.split(/[?#]/, 1)[0];
      if (raw.startsWith('/content-assets/') || raw.startsWith('/clippings-assets/')) {
        const match = /^\/(?:content-assets\/([^/]+)|clippings-assets)\/([^/]+)\/(.+)$/.exec(raw);
        if (!match) return null;
        let slug: string;
        try {
          slug = decodeURIComponent(match[2]);
        } catch {
          return null;
        }
        const target = canonicalRoutes.get(`/${match[1] ?? 'clippings'}/${slug}`);
        if (!target || (!target.file.bundle && !match[3].startsWith('assets/'))) return null;
        const path = await healthFile(
          scan.physicalRoot,
          `${contentRelative(scan.physicalRoot, target.file.directory)}/${match[3]}`,
          device
        );
        return path ? { path, accessible: !doc.public || target.public } : null;
      }
      if (raw.startsWith('/')) {
        if (!staticBase || raw.startsWith('//')) return null;
        const file = await healthFile(staticBase, raw.slice(1), staticDevice);
        if (file) staticFiles.add(file);
        return file ? { path: file, accessible: true } : null;
      }
      if (image && !doc.file.bundle && !raw.replace(/^\.\//, '').startsWith('assets/')) return null;
      const local = `${contentRelative(scan.physicalRoot, doc.file.directory)}/${raw.startsWith('./') ? raw.slice(2) : raw}`;
      const path = await healthFile(scan.physicalRoot, local, device);
      return path ? { path, accessible: true } : null;
    }
    for (const doc of documents) {
      for (const url of doc.refs.images) {
        const file = await resolveMedia(doc, url, true);
        if (file) referenced.add(file.path);
        if (!file || !file.accessible || !Object.hasOwn(bitmapTypes, extname(file.path).toLowerCase()))
          add('brokenImages', doc.path, label(url));
      }
      for (const url of doc.refs.links) {
        let target: HealthDocument | undefined,
          hash = '',
          pathname = '';
        try {
          const parsed = new URL(url, `https://local.invalid${doc.route}`);
          if (parsed.origin !== 'https://local.invalid') continue;
          hash = decodeURIComponent(parsed.hash.slice(1));
          pathname = decodeURIComponent(parsed.pathname).replace(/\/$/, '');
          const localMarkdown = /\.md$/.test(pathname);
          // Markdown links must reach the document checks, even when the source file exists.
          const download = !url.startsWith('#') && !localMarkdown && (await resolveMedia(doc, url));
          if (download) {
            referenced.add(download.path);
            if (!download.accessible) add('brokenLinks', doc.path, `${label(url)} · 目标为私有资源，公网不可访问`);
            continue;
          }
          if (url.startsWith('#')) target = doc;
          else if (localMarkdown) {
            const rawPath = decodeURIComponent(url.split(/[?#]/, 1)[0]);
            const sourcePath = posix.normalize(
              rawPath.startsWith('/') ? rawPath.slice(1) : posix.join(dirname(doc.path), rawPath)
            );
            target = sourcePaths.get(sourcePath);
          } else target = routes.get(pathname);
          const contentRoute = /^\/(?:articles|notes|projects|moments|tools|resources|clippings)\/[^/]+/.test(pathname);
          const localDownload =
            /(?:^|\/)assets\//.test(url) || /\.(?:pdf|zip|png|jpe?g|webp|gif|avif)$/i.test(pathname);
          if (!url.startsWith('#') && !contentRoute && !localMarkdown && !localDownload) continue;
          if (!target || (doc.public && !target.public) || (hash && !target.refs.anchors.has(hash)))
            add(
              'brokenLinks',
              doc.path,
              `${label(url)} · ${!target ? '目标内容不存在或无法解析' : doc.public && !target.public ? '目标为草稿、未来内容或私有收藏，公网不可访问' : '目标标题锚点不存在'}`
            );
        } catch {
          add('brokenLinks', doc.path, '无法解析的站内链接');
        }
      }
    }
    const files = await walkHealthFiles(scan.physicalRoot, scan.present, device);
    for (const file of files) {
      const path = contentRelative(scan.physicalRoot, file.path);
      if (path.split('/').includes('assets') && !referenced.has(file.path) && referencesComplete)
        add('orphanAssets', path, '未被内容正文、下载链接或封面引用；先核对外部引用，再手动清理。', {
          bytes: file.bytes
        });
    }
    const bitmaps = [
      ...files.filter((file) => Object.hasOwn(bitmapTypes, extname(file.path).toLowerCase())),
      ...(await Promise.all(
        [...staticFiles]
          .filter((path) => Object.hasOwn(bitmapTypes, extname(path).toLowerCase()))
          .map(async (path) => ({
            path,
            bytes: await lstat(path)
              .then((info) => info.size)
              .catch(() => 0)
          }))
      ))
    ];
    for (const file of bitmaps) {
      result.scannedAssets++;
      const isStatic = staticFiles.has(file.path),
        path = isStatic
          ? `static/${contentRelative(staticBase!, file.path)}`
          : contentRelative(scan.physicalRoot, file.path);
      let dimensions: Awaited<ReturnType<typeof inspectHealthBitmap>> | null = null;
      try {
        dimensions = await inspectHealthBitmap(file.path, isStatic ? staticDevice : device);
      } catch {
        add('invalidImages', path, '无法读取位图尺寸或格式不受支持；请重新导出有效位图。', { bytes: file.bytes });
      }
      if (file.bytes >= LARGE_IMAGE_WARNING_BYTES || (dimensions && dimensions.pixels >= HIGH_PIXEL_WARNING_PIXELS)) {
        const suggestedWidth = dimensions
          ? Math.min(
              1600,
              dimensions.width,
              Math.max(1, Math.floor(dimensions.width * Math.sqrt((HIGH_PIXEL_WARNING_PIXELS - 1) / dimensions.pixels)))
            )
          : 1600;
        const limit =
          file.bytes > MAX_SERVED_IMAGE_BYTES
            ? '超过 25 MiB，无法公开读取'
            : file.bytes >= MAX_TRANSFORM_INPUT
              ? '达到 12 MiB 转换上限附近，请离线压缩'
              : dimensions && dimensions.pixels > MAX_IMAGE_PIXELS
                ? '总像素超过 800 万，无法公开读取'
                : '建议压缩为 WebP / AVIF';
        const size = dimensions
          ? `${dimensions.width} × ${dimensions.height} 像素${dimensions.pages > 1 ? ` / 帧 · ${dimensions.pages} 帧 · ${dimensions.pixels} 总像素` : ''}`
          : '尺寸不可读';
        const animationAdvice = dimensions && dimensions.pages > 1 ? '（按帧数折算），也可精简帧数或改用静态封面' : '';
        add(
          'largeImages',
          path,
          `${file.bytes} 字节 · ${size} · ${limit} · 建议宽度 ≤ ${suggestedWidth}px${animationAdvice}`,
          {
            bytes: file.bytes,
            ...(dimensions ? { width: dimensions.width, height: dimensions.height } : {}),
            suggestedWidth
          }
        );
      }
    }
  } catch {
    result.available = false;
    warn('内容目录暂不可读或超过扫描预算，当前体检未完成。');
  }
  return result;
}
