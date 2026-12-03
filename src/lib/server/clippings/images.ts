import { createHash } from 'node:crypto';
import type { ClippingImage, SourceSnapshot, CaptureManifest, CaptureMode, SavedPost } from '../../clippings/types.js';
import { cleanHtml, htmlDocument, htmlToMarkdown, absoluteLink } from './extract.js';
import type { RemoteReader } from './fetch.js';
import type { Media } from '../media/service.js';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import type { Root } from 'mdast';

type MarkdownAsset = { start: number; end: number; source: string; alt: string; link: boolean };
function markdownAssets(markdown: string, base: string): MarkdownAsset[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (node) => {
    definitions.set(node.identifier.toLowerCase(), node.url);
  });
  const result: MarkdownAsset[] = [];
  visit(tree, (node) => {
    if (!['image', 'imageReference', 'link', 'linkReference'].includes(node.type)) return;
    const url = 'url' in node ? node.url : 'identifier' in node ? definitions.get(node.identifier.toLowerCase()) : null;
    if (typeof url !== 'string') return;
    const source = absoluteLink(url, base),
      start = node.position?.start.offset,
      end = node.position?.end.offset;
    if (source && start !== undefined && end !== undefined)
      result.push({
        start,
        end,
        source,
        alt: 'alt' in node ? node.alt || '收藏图片' : '',
        link: node.type === 'link' || node.type === 'linkReference'
      });
  });
  return result;
}

export function savedPostMarkdown(post: SavedPost, savedImages: ClippingImage[]) {
  const images = new Map(savedImages.map((image) => [image.source, image]));
  const doc = htmlDocument(cleanHtml(post.html, post.url));
  for (const image of doc.querySelectorAll('img')) {
    const source = absoluteLink(image.getAttribute('src') ?? '', post.url);
    const saved = source ? images.get(source) : null;
    if (saved?.state === 'ready' && saved.url) image.setAttribute('src', saved.url);
    else image.replaceWith(doc.createTextNode(`[图片未保存：${image.getAttribute('alt') || '正文图片'}]`));
  }
  // Lightbox links must point to the copied image as well, never the original CDN.
  for (const anchor of doc.querySelectorAll('a[href]')) {
    const saved = images.get(anchor.getAttribute('href') ?? '');
    if (saved?.state === 'ready' && saved.url) anchor.setAttribute('href', saved.url);
  }
  let markdown = post.markdown ?? htmlToMarkdown(doc.body.innerHTML);
  if (post.markdown !== undefined) {
    const replacements = markdownAssets(post.markdown, post.url).sort((a, b) => b.start - a.start);
    for (const asset of replacements) {
      const saved = images.get(asset.source);
      if (asset.link) continue;
      const alt = asset.alt.replace(/[[\]\\\r\n]/g, ' ');
      const replacement = saved?.state === 'ready' && saved.url ? `![${alt}](${saved.url})` : `[图片未保存：${alt}]`;
      markdown = markdown.slice(0, asset.start) + replacement + markdown.slice(asset.end);
    }
    for (const asset of markdownAssets(markdown, post.url)
      .filter((asset) => asset.link)
      .sort((a, b) => b.start - a.start)) {
      const saved = images.get(asset.source);
      if (saved?.state !== 'ready' || !saved.url) continue;
      const raw = markdown.slice(asset.start, asset.end),
        close = raw.lastIndexOf('](');
      const label = close >= 0 ? raw.slice(0, close + 1) : raw.slice(0, raw.indexOf(']') + 1);
      if (label) markdown = markdown.slice(0, asset.start) + label + '(' + saved.url + ')' + markdown.slice(asset.end);
    }
  }
  return markdown;
}

export type ImageUploader = (input: { name: string; bytes: Buffer }) => Promise<Media>;
export async function prepareSnapshot(
  snapshot: SourceSnapshot,
  mode: CaptureMode,
  read: RemoteReader,
  upload: ImageUploader,
  previous: ClippingImage[] = [],
  retryImages = false,
  importedImages: ClippingImage[] = []
) {
  const images = new Map<string, ClippingImage>();
  const documents = snapshot.posts.map((post) => ({ post, doc: htmlDocument(cleanHtml(post.html, post.url)) }));
  for (const { doc, post } of documents)
    for (const img of doc.querySelectorAll('img')) {
      const source = img.getAttribute('src') ? absoluteLink(img.getAttribute('src')!, post.url) : null;
      if (source && !images.has(source))
        images.set(source, { source, alt: img.getAttribute('alt') || '收藏图片', state: 'failed' });
    }
  for (const { post } of documents)
    if (post.markdown !== undefined)
      for (const asset of markdownAssets(post.markdown, post.url))
        if (!asset.link && !images.has(asset.source))
          images.set(asset.source, { source: asset.source, alt: asset.alt, state: 'failed' });
  let totalBytes = 0;
  for (const image of images.values()) {
    try {
      if (images.size > 100 && [...images.keys()].indexOf(image.source) >= 100)
        throw new Error('单次最多保存 100 张图片，请拆分收藏');
      const cached = previous.find((p) => p.source === image.source && p.state === 'ready' && p.mediaKey && p.url);
      const imported = importedImages.find(
        (p) => p.source === image.source && p.state === 'ready' && p.mediaKey && p.url
      );
      if (imported) {
        Object.assign(image, imported);
        continue;
      }
      if (retryImages && cached) {
        Object.assign(image, cached);
        continue;
      }
      if (totalBytes >= 100 * 1024 * 1024) throw new Error('本次图片总量超过 100 MiB，请拆分收藏');
      const remote = await read(image.source, 20 * 1024 * 1024);
      totalBytes += remote.bytes.length;
      if (totalBytes > 100 * 1024 * 1024) throw new Error('本次图片总量超过 100 MiB，请拆分收藏');
      const sha256 = createHash('sha256').update(remote.bytes).digest('hex');
      if (cached?.sha256 === sha256) {
        Object.assign(image, cached);
        continue;
      }
      const pathname = new URL(remote.url).pathname;
      const name =
        decodeURIComponent(pathname.split('/').pop() || 'clipping-image')
          .replace(/[^\p{L}\p{N}._-]/gu, '-')
          .slice(0, 150) || 'clipping-image';
      const media = await upload({ name, bytes: remote.bytes });
      if (!media.url || media.state !== 'ready') throw new Error('图床没有返回可用的图片地址');
      Object.assign(image, {
        state: 'ready',
        mediaKey: media.key,
        url: media.url,
        sha256,
        bytes: remote.bytes.length,
        mime: media.mime,
        name
      });
    } catch (e) {
      image.error = e instanceof Error ? e.message : '图片保存失败';
    }
  }
  const parts: string[] = [];
  for (const { post } of documents) {
    const markdown = savedPostMarkdown(post, [...images.values()]);
    if (snapshot.kind === 'discourse') {
      const label =
        post.number === 1
          ? mode === 'selected' && !snapshot.requestedPosts.includes(1)
            ? '主楼 · 上下文'
            : '主楼'
          : `第 ${post.number} 楼`;
      parts.push(
        `## ${label}\n\n作者：${post.name || post.author} · [原楼层](${post.url})${post.updatedAt ? ` · 原文更新于 ${post.updatedAt}` : ''}\n\n${markdown}`
      );
    } else parts.push(markdown);
  }
  const body = parts.join('\n\n---\n\n');
  if (!body.trim() || Buffer.byteLength(body) > 1024 * 1024) throw new Error('正文为空或超过 1 MiB，请缩小保存范围');
  const manifest: CaptureManifest = {
    images: [...images.values()],
    warnings: snapshot.warnings,
    posts: snapshot.posts.map((p) => p.number),
    totalPosts: snapshot.totalPosts,
    mode,
    sourceFetchedAt: snapshot.fetchedAt
  };
  return { body, manifest };
}
