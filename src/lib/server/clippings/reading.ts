import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toString } from 'mdast-util-to-string';
import type { Root } from 'mdast';
import type { ClippingVersion, SavedPost } from '../../clippings/types.js';
import { renderMarkdown } from '../markdown/render.js';
import { htmlDocument } from './extract.js';
import { canonicalUrl, discourseTarget } from './url.js';
import { savedPostMarkdown } from './images.js';

export type ReadingSection = Pick<SavedPost, 'number' | 'author' | 'name' | 'url' | 'createdAt' | 'updatedAt'> & {
  markdown: string;
};
export type SavedCopy = { id: string; canonical_url: string; posts: number[] };
export type ImageDimensions = Record<string, { width: number; height: number }>;
export function readingSections(version: ClippingVersion): ReadingSection[] {
  const snapshot = version.raw_snapshot;
  const fallback = () => [
    {
      number: 1,
      author: version.author,
      name: version.author,
      url: snapshot.url,
      createdAt: null,
      updatedAt: snapshot.updatedAt,
      markdown: version.body_markdown
    }
  ];
  if (snapshot.kind !== 'discourse') return fallback();
  const tree = unified().use(remarkParse).parse(version.body_markdown) as Root;
  const boundaries: { post: SavedPost; start: number; body: number }[] = [];
  for (let index = 0; index < tree.children.length - 1; index++) {
    const heading = tree.children[index],
      meta = tree.children[index + 1];
    if (heading.type !== 'heading' || heading.depth !== 2 || meta.type !== 'paragraph') continue;
    const post = snapshot.posts.find(
      (post) =>
        (post.number === 1
          ? /^主楼(?: · 上下文)?$/u.test(toString(heading))
          : toString(heading) === `第 ${post.number} 楼`) &&
        meta.children.some((node) => node.type === 'link' && node.url === post.url) &&
        toString(meta).startsWith('作者：')
    );
    if (!post || heading.position?.start.offset === undefined || meta.position?.end.offset === undefined) continue;
    const previous = tree.children[index - 1];
    boundaries.push({
      post,
      start: previous?.type === 'thematicBreak' ? previous.position!.start.offset! : heading.position.start.offset,
      body: meta.position.end.offset
    });
  }
  // Split only verified top-level post boundaries; a heading in quoted text or a code sample is content.
  if (
    boundaries.length !== snapshot.posts.length ||
    boundaries.some((b, i) => b.post.number !== snapshot.posts[i].number)
  )
    return fallback();
  return boundaries.map(({ post, body }, i) => ({
    number: post.number,
    author: post.author,
    name: post.name,
    url: post.url,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    markdown: version.body_markdown.slice(body, boundaries[i + 1]?.start).trim()
  }));
}

export function decorateClippingHtml(
  html: string,
  current: { id: string; url: string; posts: number[] },
  copies: SavedCopy[],
  prefix = 'post-1',
  dimensions: ImageDimensions = {}
) {
  const doc = htmlDocument(html);
  for (const image of doc.querySelectorAll('img[src]')) {
    const size = dimensions[image.getAttribute('src')!];
    if (size && size.width > 0 && size.height > 0) {
      image.setAttribute('width', String(size.width));
      image.setAttribute('height', String(size.height));
    }
  }
  for (const heading of doc.querySelectorAll('[id]')) heading.id = `${prefix}-${heading.id}`;
  for (const link of doc.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href')!;
    if (href.startsWith('#')) {
      link.setAttribute('href', `#${prefix}-${href.slice(1)}`);
      continue;
    }
    try {
      const canonical = canonicalUrl(href),
        target = discourseTarget(href),
        ownTarget = discourseTarget(current.url);
      let destination: string | null = null;
      if (target && ownTarget?.topic === target.topic && current.posts.includes(target.post ?? 1))
        destination = `#post-${target.post ?? 1}`;
      else {
        const exact = copies.find((copy) => copy.canonical_url === canonical);
        const topic = target
          ? copies.find(
              (copy) =>
                copy.canonical_url === `https://linux.do/t/topic/${target.topic}` &&
                copy.posts.includes(target.post ?? 1)
            )
          : undefined;
        const copy = exact ?? topic;
        if (copy)
          destination = `/clippings/${copy.id}${target?.post && copy.posts.includes(target.post) ? `#post-${target.post}` : ''}`;
      }
      if (destination) {
        link.setAttribute('href', destination);
        link.setAttribute('title', destination.startsWith('#') ? '跳到已保存楼层' : '阅读站内收藏副本');
        link.setAttribute('data-clipping-link', 'saved');
      } else {
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
        link.setAttribute('data-clipping-link', 'external');
      }
      const paragraph = link.parentElement;
      if (
        paragraph?.tagName === 'P' &&
        !link.querySelector('img') &&
        paragraph.textContent?.trim() === link.textContent?.trim() &&
        paragraph.querySelectorAll('a').length === 1
      ) {
        link.classList.add('saved-link-card');
        const caption = doc.createElement('small');
        caption.textContent = destination ? '已保存 · 站内副本' : `${new URL(href).hostname} · 原网站`;
        link.append(caption);
      }
    } catch {
      /* Relative media links and unsupported URLs retain the sanitized renderer output. */
    }
  }
  return doc.body.innerHTML;
}

export async function renderClippingReading(
  version: ClippingVersion,
  clipping: { id: string; source_url: string },
  copies: SavedCopy[],
  dimensions: ImageDimensions = {}
) {
  const sections = readingSections(version);
  const structured = sections.length === version.raw_snapshot.posts.length;
  const current = { id: clipping.id, url: clipping.source_url, posts: sections.map((p) => p.number) };
  return Promise.all(
    sections.map(async (section) => {
      const html = decorateClippingHtml(
        (await renderMarkdown(readingMarkdown(version, section, structured), 'preview')).html,
        current,
        copies,
        `post-${section.number}`,
        dimensions
      );
      const doc = htmlDocument(html);
      const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
      return {
        ...section,
        markdown: undefined,
        html,
        preview: text.slice(0, 180) + (text.length > 180 ? '…' : ''),
        collapsible:
          section.number !== 1 &&
          (text.length > 240 ||
            doc.querySelectorAll('p,li,blockquote,h2,h3,h4').length > 5 ||
            !!doc.querySelector('img,pre,table'))
      };
    })
  );
}

function readingMarkdown(version: ClippingVersion, section: ReadingSection, structured: boolean) {
  const source =
    version.raw_snapshot.kind === 'discourse' && structured
      ? version.raw_snapshot.posts.find((post) => post.number === section.number)
      : null;
  return source && (source.html.trim() || source.markdown?.trim())
    ? savedPostMarkdown(source, version.manifest.images)
    : section.markdown;
}
