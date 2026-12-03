import { parseHTML } from 'linkedom';
import { Readability } from '@mozilla/readability';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import type { CaptureMode, SourceSnapshot, SavedPost } from '../../clippings/types.js';
import { discourseTarget, sourceUrl } from './url.js';
import type { RemoteReader } from './fetch.js';

export function htmlDocument(html: string) {
  return parseHTML(`<html><head></head><body>${html}</body></html>`).document;
}
export function absoluteLink(value: string, base: string): string | null {
  try {
    const url = new URL(value, base);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
export function cleanHtml(html: string, base: string): string {
  const doc = htmlDocument(html);
  doc
    .querySelectorAll('script,style,iframe,object,embed,form,input,button,svg,canvas,link,meta,noscript')
    .forEach((e) => e.remove());
  doc.querySelectorAll('img.emoji').forEach((e) => e.replaceWith(doc.createTextNode(e.getAttribute('alt') ?? '')));
  doc
    .querySelectorAll('.lightbox-wrapper .meta, a.anchor, .onebox .source, .onebox .site-icon')
    .forEach((e) => e.remove());
  for (const element of doc.querySelectorAll('*')) {
    for (const attr of [...element.attributes])
      if (/^on/i.test(attr.name) || ['style', 'srcset'].includes(attr.name)) element.removeAttribute(attr.name);
    for (const attr of ['href', 'src']) {
      if (!element.hasAttribute(attr)) continue;
      const absolute = absoluteLink(element.getAttribute(attr) ?? '', base);
      if (absolute) element.setAttribute(attr, absolute);
      else element.removeAttribute(attr);
    }
  }
  for (const image of doc.querySelectorAll('img')) {
    const original = image.closest('a.lightbox')?.getAttribute('href');
    const lazy = image.getAttribute('data-src') || image.getAttribute('data-original');
    const chosen = original || (lazy && absoluteLink(lazy, base)) || image.getAttribute('src');
    if (chosen) image.setAttribute('src', chosen);
  }
  return doc.body.innerHTML;
}
export function htmlToMarkdown(html: string): string {
  const doc = htmlDocument(html);
  for (const quote of doc.querySelectorAll('aside.quote')) {
    const body = quote.querySelector('blockquote');
    if (body) body.replaceWith(...body.childNodes);
  }
  const emoji: Record<string, string> = {
    ':check_box_with_check:': '☑',
    ':white_check_mark:': '✅',
    ':cross_mark:': '❌',
    ':x:': '❌',
    ':warning:': '⚠',
    ':heart:': '❤',
    ':+1:': '👍',
    ':thumbsup:': '👍'
  };
  const replaceEmoji = (node: Node) => {
    if (node.nodeName === 'CODE' || node.nodeName === 'PRE') return;
    if (node.nodeType === 3 && node.textContent)
      node.textContent = node.textContent.replace(/:[\w+-]+:/g, (alias) => emoji[alias] ?? alias);
    else for (const child of [...node.childNodes]) replaceEmoji(child);
  };
  replaceEmoji(doc.body);
  const converter = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  converter.use(gfm);
  converter.addRule('discourse-quote', {
    filter: (node) => node.nodeName === 'ASIDE' && node.classList.contains('quote'),
    replacement: (content) =>
      `\n\n${content
        .trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')}\n\n`
  });
  converter.addRule('details', {
    filter: 'details',
    replacement: (content) => `\n\n${content}\n\n`
  });
  return converter.turndown(doc.body.innerHTML).trim();
}

type DiscoursePost = {
  id: number;
  post_number: number;
  username: string;
  name?: string;
  cooked: string;
  created_at?: string;
  updated_at?: string;
};
type DiscourseTopic = {
  title: string;
  posts_count?: number;
  post_stream: { posts: DiscoursePost[]; stream?: number[] };
};
function decodeTopic(bytes: Buffer): DiscourseTopic {
  let d: DiscourseTopic;
  try {
    d = JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new Error('帖子接口未返回有效内容，可能需要浏览器验证');
  }
  if (!d?.post_stream || !Array.isArray(d.post_stream.posts)) throw new Error('帖子内容不可读取，可能需要登录');
  return d;
}
function validPost(p: DiscoursePost) {
  return (
    p &&
    Number.isSafeInteger(p.id) &&
    Number.isSafeInteger(p.post_number) &&
    p.post_number > 0 &&
    typeof p.cooked === 'string' &&
    typeof p.username === 'string'
  );
}
export async function extractDiscourse(
  url: string,
  mode: CaptureMode,
  selection: number[],
  read: RemoteReader
): Promise<SourceSnapshot> {
  const target = discourseTarget(url);
  if (!target) throw new Error('不是受支持的 Linux.do 帖子地址');
  const base = `https://linux.do/t/topic/${target.topic}`;
  const topic = decodeTopic((await read(`${base}.json`)).bytes);
  const all = new Map<number, DiscoursePost>();
  const warnings: string[] = [];
  function merge(posts: DiscoursePost[]) {
    for (const p of posts) if (validPost(p)) all.set(p.id, p);
  }
  merge(topic.post_stream.posts);
  const main = [...all.values()].find((p) => p.post_number === 1);
  if (!main) throw new Error('来源未返回主楼，未将回复误存为主楼');
  const requested =
    mode === 'selected' ? [...new Set(selection.length ? selection : target.post ? [target.post] : [])] : [];
  if (mode === 'selected' && !requested.length) throw new Error('请指定要收藏的楼层');
  if (mode === 'selected') {
    for (const number of requested) {
      if ([...all.values()].some((p) => p.post_number === number)) continue;
      try {
        merge(decodeTopic((await read(`${base}/${number}.json`)).bytes).post_stream.posts);
      } catch {
        warnings.push(`第 ${number} 楼未能读取，可稍后重新抓取`);
      }
    }
  } else if (mode !== 'main') {
    const stream = topic.post_stream.stream;
    if (!Array.isArray(stream)) warnings.push('来源没有提供完整楼层清单，当前只保存已返回的楼层');
    const missing = (stream ?? []).filter((id) => !all.has(id));
    if (missing.length > 1000) warnings.push('帖子超过本次 1000 个补充楼层的上限，尚未保存全部内容');
    for (let i = 0; i < Math.min(missing.length, 1000); i += 50) {
      const ids = missing.slice(i, i + 50);
      const query = new URLSearchParams();
      for (const id of ids) query.append('post_ids[]', String(id));
      try {
        const data = JSON.parse(
          (await read(`https://linux.do/t/${target.topic}/posts.json?${query}`)).bytes.toString('utf8')
        );
        if (!Array.isArray(data?.post_stream?.posts)) throw new Error('楼层返回无效');
        merge(data.post_stream.posts);
      } catch {
        warnings.push(`有 ${ids.length} 个楼层未能读取，作者补充或回复可能不完整`);
      }
    }
    const unreturned = (stream ?? []).filter((id) => !all.has(id)).length;
    if (unreturned && !warnings.length) warnings.push(`来源还有 ${unreturned} 个楼层不可读取，保存范围不完整`);
  }
  const chosen = [...all.values()]
    .filter(
      (p) =>
        p.post_number === 1 ||
        (mode === 'selected' && requested.includes(p.post_number)) ||
        mode === 'all' ||
        (mode === 'author' && p.username === main.username)
    )
    .sort((a, b) => a.post_number - b.post_number);
  for (const number of requested)
    if (!chosen.some((p) => p.post_number === number) && !warnings.some((w) => w.startsWith(`第 ${number} 楼`)))
      warnings.push(`第 ${number} 楼未返回，尚未保存该楼层`);
  const posts: SavedPost[] = chosen.map((p) => ({
    number: p.post_number,
    author: p.username,
    name: p.name || p.username,
    html: p.cooked,
    createdAt: p.created_at ?? null,
    updatedAt: p.updated_at ?? null,
    url: `${base}/${p.post_number}`
  }));
  return {
    format: 1,
    kind: 'discourse',
    title: topic.title || `Linux.do 帖子 ${target.topic}`,
    author: main.username,
    url,
    fetchedAt: new Date().toISOString(),
    updatedAt: main.updated_at ?? null,
    posts,
    totalPosts: topic.posts_count ?? topic.post_stream.stream?.length ?? null,
    requestedPosts: requested,
    warnings
  };
}

export function extractWeb(html: string, url: string, manual = false): SourceSnapshot {
  if (Buffer.byteLength(html) > 8 * 1024 * 1024) throw new Error('网页文件最大 8 MiB');
  const { document } = parseHTML(html);
  Object.defineProperty(document, 'documentURI', { value: url, configurable: true });
  const title =
    document.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    document.title ||
    sourceUrl(url).hostname;
  const author = document.querySelector('meta[name="author"]')?.getAttribute('content') || '';
  let content: string | null = null;
  try {
    content = new Readability(document.cloneNode(true) as Document, { charThreshold: 100 }).parse()?.content ?? null;
  } catch {
    /* Fall back to explicit article landmarks. */
  }
  content ||= document.querySelector('article,main,[role="main"]')?.innerHTML ?? null;
  const warnings = ['仅保存当前页面正文；正文中的外链、视频和附件未自动下载'];
  if (!content && manual) {
    content = document.body?.innerHTML ?? html;
    warnings.push('手动导入的网页未识别到正文区域，请核对保存范围');
  }
  if (!content || htmlDocument(content).body.textContent.trim().length < 20)
    throw new Error('未识别到可读正文，请使用手动补录或导入网页文件');
  return {
    format: 1,
    kind: manual ? 'manual' : 'web',
    title: title.slice(0, 300),
    author,
    url,
    fetchedAt: new Date().toISOString(),
    updatedAt: null,
    totalPosts: null,
    requestedPosts: [],
    warnings,
    posts: [{ number: 1, author, name: author, createdAt: null, updatedAt: null, html: content, url }]
  };
}
