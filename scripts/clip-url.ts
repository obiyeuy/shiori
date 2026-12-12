/**
 * Local CLI web/Discourse clipper -> self-contained personal-site-content/clippings/<slug>/ bundle.
 *
 * Usage:
 *   node node_modules/tsx/dist/cli.mjs scripts/clip-url.ts <https-url> \
 *     [--out /Users/yyb/Projects/personal-site-content/clippings] \
 *     [--slug custom-slug] [--tags tag1,tag2] [--collection 主题]
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';
import { serializeFrontmatter, validSlug } from '../src/lib/server/content/frontmatter.js';

type CliArgs = {
  url: string;
  outRoot: string;
  slug?: string;
  tags: string[];
  collection?: string;
};

function parseArgs(argv: string[]): CliArgs {
  let url = '';
  let outRoot = process.env.CLIPPINGS_OUT_DIR ?? '/Users/yyb/Projects/personal-site-content/clippings';
  let slug: string | undefined;
  let tags: string[] = [];
  let collection: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) outRoot = argv[++i];
    else if (arg === '--slug' && argv[i + 1]) slug = argv[++i];
    else if (arg === '--tags' && argv[i + 1])
      tags = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    else if (arg === '--collection' && argv[i + 1]) collection = argv[++i].trim();
    else if (!arg.startsWith('--') && !url) url = arg;
  }
  if (!url) {
    console.error(
      '用法: tsx scripts/clip-url.ts <https://...> [--out DIR] [--slug SLUG] [--tags a,b] [--collection 名称]'
    );
    process.exit(1);
  }
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('仅支持 http/https 链接');
  }
  return { url: parsed.toString(), outRoot, slug, tags, collection };
}

function makeSlug(url: string, explicit?: string): string {
  if (explicit) {
    if (!validSlug(explicit)) throw new Error(`无效 slug: ${explicit}`);
    return explicit;
  }
  const parsed = new URL(url);
  const segs = parsed.pathname
    .split('/')
    .map((s) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
    )
    .filter((s) => s.length >= 2);
  const datePrefix = new Date().toISOString().slice(0, 10);
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 8);
  const tail = segs.slice(-2).join('-').slice(0, 40);
  const candidate = tail ? `${datePrefix}-${tail}-${hash}` : `clip-${datePrefix}-${hash}`;
  return validSlug(candidate) ? candidate : `clip-${datePrefix}-${hash}`;
}

const formatExt: Record<string, string> = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
  gif: '.gif',
  avif: '.avif'
};

async function downloadImage(
  rawSrc: string,
  baseUrl: string,
  assetsDir: string,
  seen: Map<string, string>
): Promise<string | null> {
  let target: URL;
  try {
    target = new URL(rawSrc, baseUrl);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(target.protocol)) return null;
  const key = target.toString();
  if (seen.has(key)) return seen.get(key)!;
  try {
    const res = await fetch(key, {
      headers: { 'user-agent': 'personal-site-clipper/1.0' },
      signal: AbortSignal.timeout(15_000)
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 20 * 1024 * 1024) return null;
    const meta = await sharp(buf).metadata();
    const ext = formatExt[meta.format ?? ''];
    if (!ext || !meta.width || !meta.height) return null;
    const hash = createHash('sha256').update(buf).digest('hex').slice(0, 16);
    const rel = `assets/${hash}${ext}`;
    await mkdir(assetsDir, { recursive: true });
    await writeFile(resolve(assetsDir, `${hash}${ext}`), buf);
    seen.set(key, rel);
    return rel;
  } catch {
    return null;
  }
}

async function htmlToMarkdown(
  root: Element,
  baseUrl: string,
  assetsDir: string,
  seenImages: Map<string, string>
): Promise<string> {
  const lines: string[] = [];

  async function renderInline(node: Node): Promise<string> {
    if (node.nodeType === 3) return (node.textContent ?? '').replace(/\s+/g, ' ');
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'noscript', 'svg', 'iframe'].includes(tag)) return '';
    if (tag === 'br') return '\n';
    if (tag === 'code') return `\`${(el.textContent ?? '').replace(/`/g, '\\`')}\``;
    if (tag === 'img') {
      const src = el.getAttribute('src') || el.getAttribute('data-src') || '';
      if (!src) return '';
      const alt = (el.getAttribute('alt') ?? '').replace(/[\r\n\]]+/g, ' ').trim();
      const local = await downloadImage(src, baseUrl, assetsDir, seenImages);
      return local ? `![${alt}](${local})` : '';
    }
    const inner = (await Promise.all(Array.from(el.childNodes).map(renderInline))).join('');
    if (tag === 'strong' || tag === 'b') return inner.trim() ? `**${inner.trim()}**` : '';
    if (tag === 'em' || tag === 'i') return inner.trim() ? `*${inner.trim()}*` : '';
    if (tag === 'a') {
      const href = el.getAttribute('href');
      if (!href) return inner;
      try {
        const abs = new URL(href, baseUrl).toString();
        return inner.trim() ? `[${inner.trim()}](${abs})` : abs;
      } catch {
        return inner;
      }
    }
    return inner;
  }

  async function walk(node: Node): Promise<void> {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').trim();
      if (text) lines.push(text, '');
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (['script', 'style', 'noscript', 'nav', 'footer', 'aside', 'header', 'form'].includes(tag)) return;
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(6, Math.max(2, Number(tag[1])));
      const text = (await renderInline(el)).trim();
      if (text) lines.push(`${'#'.repeat(level)} ${text}`, '');
      return;
    }
    if (tag === 'pre') {
      const code = (el.textContent ?? '').replace(/\n+$/, '');
      if (code.trim()) lines.push('```', code, '```', '');
      return;
    }
    if (tag === 'blockquote') {
      const text = (await renderInline(el)).trim();
      if (text) {
        lines.push(...text.split('\n').map((line) => `> ${line}`), '');
      }
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      let idx = 1;
      for (const child of Array.from(el.children)) {
        if (child.tagName.toLowerCase() !== 'li') continue;
        const text = (await renderInline(child)).trim();
        if (text) lines.push(tag === 'ol' ? `${idx++}. ${text}` : `- ${text}`);
      }
      lines.push('');
      return;
    }
    if (tag === 'p' || tag === 'figure') {
      const text = (await renderInline(el)).trim();
      if (text) lines.push(text, '');
      return;
    }
    if (tag === 'img') {
      const md = await renderInline(el);
      if (md) lines.push(md, '');
      return;
    }
    for (const child of Array.from(el.childNodes)) {
      await walk(child);
    }
  }

  for (const child of Array.from(root.childNodes)) {
    await walk(child);
  }
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function clipDiscourse(url: string, assetsDir: string, seenImages: Map<string, string>) {
  const parsed = new URL(url);
  if (!/\/t\/[^/]+\/\d+/.test(parsed.pathname)) return null;
  const jsonUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}.json`;
  const res = await fetch(jsonUrl, {
    headers: { 'user-agent': 'personal-site-clipper/1.0', accept: 'application/json' },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) return null;
  const data = (await res.json()) as {
    title?: string;
    tags?: string[];
    post_stream?: {
      posts?: Array<{
        post_number: number;
        username?: string;
        name?: string;
        created_at?: string;
        cooked?: string;
      }>;
    };
  };
  const posts = data.post_stream?.posts ?? [];
  if (!posts.length) return null;
  const op = posts[0];
  const opDom = parseHTML(`<div>${op.cooked ?? ''}</div>`).document.querySelector('div')!;
  const opBody = await htmlToMarkdown(opDom, url, assetsDir, seenImages);
  const parts = [opBody];
  for (const reply of posts.slice(1, 20)) {
    const dom = parseHTML(`<div>${reply.cooked ?? ''}</div>`).document.querySelector('div')!;
    const body = await htmlToMarkdown(dom, url, assetsDir, seenImages);
    if (!body) continue;
    const author = reply.name || reply.username || '匿名';
    const time = reply.created_at ? ` · ${reply.created_at.slice(0, 10)}` : '';
    parts.push(`---\n\n### #${reply.post_number} ${author}${time}\n\n${body}`);
  }
  return {
    title: data.title ?? url,
    author: op.name || op.username || undefined,
    tags: Array.isArray(data.tags) ? data.tags : [],
    body: parts.filter(Boolean).join('\n\n')
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const slug = makeSlug(args.url, args.slug);
  const bundleDir = resolve(args.outRoot, slug);
  const assetsDir = resolve(bundleDir, 'assets');
  const seenImages = new Map<string, string>();

  let result = await clipDiscourse(args.url, assetsDir, seenImages);
  if (!result) {
    const res = await fetch(args.url, {
      headers: { 'user-agent': 'personal-site-clipper/1.0' },
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) throw new Error(`抓取失败：HTTP ${res.status}`);
    const html = await res.text();
    const { document } = parseHTML(html);
    const title =
      document.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() ||
      document.querySelector('h1')?.textContent?.trim() ||
      document.querySelector('title')?.textContent?.trim() ||
      slug;
    const author = document.querySelector('meta[name="author"]')?.getAttribute('content')?.trim() || undefined;
    const contentRoot = document.querySelector('article') || document.querySelector('main') || document.body;
    const body = contentRoot ? await htmlToMarkdown(contentRoot, args.url, assetsDir, seenImages) : '';
    result = { title, author, tags: [], body };
  }

  const mergedTags = [...new Set([...args.tags, ...result.tags])];
  const frontmatter: Record<string, unknown> = {
    title: result.title,
    sourceUrl: args.url,
    sourceName: new URL(args.url).hostname,
    clippedAt: new Date().toISOString()
  };
  if (result.author) frontmatter.author = result.author;
  if (args.collection) frontmatter.collection = args.collection;
  if (mergedTags.length) frontmatter.tags = mergedTags;

  await mkdir(bundleDir, { recursive: true });
  const mdPath = resolve(bundleDir, 'index.md');
  const content = `${serializeFrontmatter(frontmatter)}\n\n# ${result.title}\n\n${result.body}\n`;
  await writeFile(mdPath, content, 'utf8');

  console.log(
    JSON.stringify(
      {
        ok: true,
        slug,
        path: mdPath,
        imagesSaved: seenImages.size,
        next: 'sh /Users/yyb/Projects/personal-site/ops/publish-content.sh "clip: ' + result.title.slice(0, 40) + '"'
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
