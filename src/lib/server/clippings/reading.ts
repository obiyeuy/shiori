import { unified } from 'unified';
import remarkParse from 'remark-parse';
import { toString } from 'mdast-util-to-string';
import type { Root } from 'mdast';
import { parseHTML } from 'linkedom';
import type { SavedPost } from '../../clippings/types.js';
import { renderMarkdown, type RenderMarkdownOptions } from '../markdown/render.js';
import { canonicalUrl, discourseTarget } from './url.js';

const htmlDocument = (html: string) => parseHTML(`<html><head></head><body>${html}</body></html>`).document;

export type ReadingSection = Pick<SavedPost, 'number' | 'author' | 'name' | 'url' | 'createdAt' | 'updatedAt'> & {
  markdown: string;
};
export type SavedCopy = { id: string; canonical_url: string; posts: number[] };
export type ImageDimensions = Record<string, { width: number; height: number }>;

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
      link.setAttribute('href', /^#post-\d+$/.test(href) ? href : `#${prefix}-${href.slice(1)}`);
      continue;
    }
    try {
      const canonical = canonicalUrl(href),
        target = discourseTarget(href),
        ownTarget = current.url ? discourseTarget(current.url) : null;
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

export type RenderedClippingSection = Omit<ReadingSection, 'markdown'> & {
  html: string;
  preview: string;
  collapsible: boolean;
  unresolved: string[];
};
export function markdownClippingSections(
  markdown: string,
  clipping: { author: string; source_url: string }
): ReadingSection[] {
  const parser = unified().use(remarkParse);
  const tree = parser.parse(markdown) as Root;
  const boundaries: { start: number; body: number; number: number; author: string; url: string }[] = [];
  for (let index = 0; index < tree.children.length - 1; index++) {
    const heading = tree.children[index],
      meta = tree.children[index + 1];
    if (heading.type !== 'heading' || heading.depth !== 2 || meta.type !== 'paragraph') continue;
    const name = toString(heading);
    const match = /^(?:主楼(?: · 上下文)?|第\s*(\d+)\s*楼)$/.exec(name);
    const metaStart = meta.position?.start.offset;
    if (metaStart === undefined) continue;
    const newline = markdown.indexOf('\n', metaStart);
    const metaEnd = newline < 0 ? markdown.length : newline;
    const metadata = parser.parse(markdown.slice(metaStart, metaEnd)) as Root;
    const paragraph = metadata.children[0];
    const line = toString(metadata);
    if (!match || !line.startsWith('作者：')) continue;
    const number = match[1] ? Number(match[1]) : 1;
    if (!Number.isSafeInteger(number) || number < 1 || boundaries.some((boundary) => boundary.number === number))
      continue;
    const link =
      paragraph?.type === 'paragraph'
        ? paragraph.children.find((node) => node.type === 'link' && /^https?:\/\//.test(node.url))
        : undefined;
    const author = line
      .slice('作者：'.length)
      .split(/[\n·|｜]/)[0]
      .trim();
    const previous = tree.children[index - 1];
    if (heading.position?.start.offset === undefined || meta.position?.end.offset === undefined) continue;
    boundaries.push({
      number,
      author: author || clipping.author,
      url: link?.type === 'link' ? link.url : clipping.source_url,
      start: previous?.type === 'thematicBreak' ? previous.position!.start.offset! : heading.position.start.offset,
      body: metaEnd
    });
  }
  if (!boundaries.length)
    return [
      {
        number: 1,
        author: clipping.author,
        name: clipping.author,
        url: clipping.source_url,
        createdAt: null,
        updatedAt: null,
        markdown
      }
    ];
  return boundaries.map((boundary, index) => ({
    number: boundary.number,
    author: boundary.author,
    name: boundary.author,
    url: boundary.url,
    createdAt: null,
    updatedAt: null,
    // Preserve any introduction before the first post instead of silently discarding it.
    markdown:
      `${index === 0 ? markdown.slice(0, boundary.start).trim() : ''}\n\n${markdown.slice(boundary.body, boundaries[index + 1]?.start).trim()}`.trim()
  }));
}
export async function renderMarkdownClippingSections(
  markdown: string,
  clipping: { id: string; author: string; source_url: string },
  copies: SavedCopy[] = [],
  options: RenderMarkdownOptions = {}
): Promise<RenderedClippingSection[]> {
  const sections = markdownClippingSections(markdown, clipping);
  const current = { id: clipping.id, url: clipping.source_url, posts: sections.map((section) => section.number) };
  return Promise.all(
    sections.map(async (section, index) => {
      const rendered = await renderMarkdown(section.markdown, { ...options, stripFirstH1: index === 0 });
      const html = decorateClippingHtml(rendered.html, current, copies, `post-${section.number}`);
      const doc = htmlDocument(html);
      const text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
      const { markdown: _markdown, ...metadata } = section;
      return {
        ...metadata,
        html,
        unresolved: rendered.unresolved,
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
