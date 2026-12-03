import type { SourceSnapshot } from '../../clippings/types.js';
import { sourceUrl, discourseTarget } from './url.js';
import { renderMarkdown } from '../markdown/render.js';

function scalar(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed.slice(1, -1).replace(/\\"/g, '"');
    }
  }
  return trimmed.startsWith("'") && trimmed.endsWith("'") ? trimmed.slice(1, -1).replace(/''/g, "'") : trimmed;
}
// Read the small scalar/list frontmatter contract emitted by Discourse Saver; never evaluate YAML tags.
export async function markdownImport(markdown: string, fallback: { title?: string; url?: string } = {}) {
  if (Buffer.byteLength(markdown) > 1024 * 1024) throw new Error('Markdown 正文最大 1 MiB');
  let body = markdown.replace(/^\uFEFF/, '');
  const metadata: Record<string, string> = {};
  const tags: string[] = [];
  const front = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(body);
  if (front) {
    let readingTags = false;
    for (const line of front[1].split(/\r?\n/)) {
      const field = /^([^\s:#][^:]*):\s*(.*)$/.exec(line);
      if (field) {
        const key = field[1].trim();
        metadata[key] = scalar(field[2]);
        readingTags = key === 'tags';
        if (readingTags && field[2].trim().startsWith('['))
          for (const tag of field[2].replace(/^\s*\[|\]\s*$/g, '').split(',')) {
            if (tag.trim()) tags.push(scalar(tag));
          }
      } else if (readingTags) {
        const item = /^\s+-\s+(.+)$/.exec(line);
        if (item) tags.push(scalar(item[1]));
      }
    }
    body = body.slice(front[0].length).trimStart();
  }
  const url = sourceUrl(metadata['来源'] || metadata.source || metadata.url || fallback.url || '').href;
  const title = (
    metadata['标题'] ||
    metadata.title ||
    /^#\s+(.+)$/m.exec(body)?.[1] ||
    fallback.title ||
    new URL(url).hostname
  ).slice(0, 300);
  const author = (metadata['作者'] || metadata.author || '').slice(0, 120);
  const warnings = ['从 Markdown 文件导入；原始楼层范围以文件内容为准'];
  const html = (await renderMarkdown(body, 'preview')).html;
  const target = discourseTarget(url);
  const snapshot: SourceSnapshot = {
    format: 1,
    kind: 'manual',
    title,
    author,
    url,
    fetchedAt: new Date().toISOString(),
    updatedAt: null,
    posts: [{ number: 1, author, name: author, createdAt: null, updatedAt: null, html, markdown: body, url }],
    totalPosts: null,
    requestedPosts: target?.post ? [target.post] : [],
    warnings,
    incomplete: false
  };
  return {
    snapshot,
    tags: [...new Set(tags)].filter((tag) => tag.length > 0 && tag.length <= 50).slice(0, 30),
    collection: metadata['分类'] || metadata.category || ''
  };
}
