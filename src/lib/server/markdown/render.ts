import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import { visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';
import { codeToHtml, bundledLanguages } from 'shiki';
import { sizedImage, imageSrcset } from '../../presentation/images.js';
import { safePublicUrl } from '../content/validation.js';
import type { Root, RootContent } from 'mdast';
import type { Root as HtmlRoot } from 'hast';
export type MediaReference = { key: string; variant: 'display' | 'original'; description: string };
export type ResolvedImage = { src: string; width?: number; height?: number };
export type RenderMarkdownOptions = {
  resolveImage?: (rawUrl: string) => ResolvedImage | null;
  stripFirstH1?: boolean;
  stripMatchingH1?: string;
  allowExternalHttpsImages?: boolean;
};
export type RenderedDocument = {
  html: string;
  text: string;
  toc: { id: string; text: string; depth: number }[];
  media: MediaReference[];
  diagrams: string[];
  hasContent: boolean;
  unresolved: string[];
  extractedTitle?: string;
};
function safeLocalAssetSrc(value: string): boolean {
  if (/[\s\\\u0000-\u001f\u007f]/u.test(value) || !value.startsWith('/') || value.startsWith('//')) return false;
  try {
    const rawPath = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    if (/[%\\\u0000-\u001f\u007f]/.test(rawPath) || rawPath.split('/').includes('..')) return false;
    const url = new URL(value, 'https://local.invalid');
    const path = decodeURIComponent(url.pathname);
    return (
      url.origin === 'https://local.invalid' &&
      !/[%\\\u0000-\u001f\u007f]/.test(path) &&
      !path.split('/').includes('..') &&
      /^\/(?:content-assets|clippings-assets)\//.test(path)
    );
  } catch {
    return false;
  }
}
export async function renderMarkdown(
  source: string,
  options: RenderMarkdownOptions | 'public' | 'preview' = {}
): Promise<RenderedDocument> {
  const settings = typeof options === 'string' ? {} : options;
  if (Buffer.byteLength(source) > 1024 * 1024) throw new Error('正文超过 1 MiB');
  const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);
  const tree = parser.parse(source) as Root;
  // Bound amplification before KaTeX, highlighting or recursive tree transforms run.
  const stack: { node: Root | RootContent; depth: number }[] = [{ node: tree, depth: 0 }];
  let nodes = 0,
    mathBytes = 0,
    mathCount = 0,
    codeBytes = 0,
    codeCount = 0,
    diagramCount = 0;
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    if (++nodes > 20000 || depth > 64) throw new Error('正文结构过于复杂');
    if (node.type === 'math' || node.type === 'inlineMath' || (node.type === 'code' && node.lang === 'math')) {
      const size = Buffer.byteLength(node.value);
      mathBytes += size;
      if (size > 8192 || mathBytes > 32768 || ++mathCount > 128) throw new Error('公式超过渲染预算');
    }
    if (node.type === 'code') {
      const size = Buffer.byteLength(node.value);
      codeBytes += size;
      if (size > 65536 || codeBytes > 131072 || ++codeCount > 64) throw new Error('代码超过渲染预算');
      if (node.lang === 'mermaid' && (size > 16384 || ++diagramCount > 16)) throw new Error('图表超过渲染预算');
    }
    if ('children' in node)
      for (const child of node.children) stack.push({ node: child as RootContent, depth: depth + 1 });
  }
  const result: RenderedDocument = {
    html: '',
    text: '',
    toc: [],
    media: [],
    diagrams: [],
    hasContent: false,
    unresolved: []
  };
  const definitions = new Map<string, { url: string; title?: string | null }>();
  const sizes = new Map<string, ResolvedImage>();
  const firstContent = tree.children.findIndex((node) => node.type !== 'definition');
  if (firstContent !== -1) {
    const leading = tree.children[firstContent];
    if (leading.type === 'heading' && leading.depth === 1) {
      const headingText = toString(leading);
      result.extractedTitle = headingText;
      const shouldStrip =
        settings.stripFirstH1 === true ||
        (typeof settings.stripMatchingH1 === 'string' && headingText.trim() === settings.stripMatchingH1.trim());
      if (shouldStrip) tree.children.splice(firstContent, 1);
    }
  }
  visit(tree, 'definition', (node) => {
    definitions.set(node.identifier.toLowerCase(), node);
  });
  visit(tree, (node, index, parent) => {
    if ((node.type === 'linkReference' || node.type === 'imageReference') && parent && index !== undefined) {
      const ref = definitions.get(node.identifier.toLowerCase());
      if (ref)
        parent.children[index] =
          node.type === 'imageReference'
            ? { type: 'image', url: ref.url, title: ref.title, alt: node.alt }
            : { type: 'link', url: ref.url, title: ref.title, children: node.children };
    }
  });
  const readable: string[] = [];
  visit(tree, (node, index, parent) => {
    if (node.type === 'html' && parent && index !== undefined) {
      parent.children[index] = { type: 'text', value: node.value } as RootContent;
      return;
    }
    if (node.type === 'heading') {
      const id = `heading-${result.toc.length + 1}`;
      node.data = { hProperties: { id } };
      result.toc.push({ id, text: toString(node), depth: node.depth });
    }
    if (node.type === 'code' || node.type === 'math' || node.type === 'inlineMath') result.hasContent = true;
    if (node.type === 'code' && node.lang === 'mermaid') result.diagrams.push(node.value);
    if (node.type === 'text') readable.push(node.value);
    if (node.type === 'image' || node.type === 'link') {
      const resolved = node.type === 'image' ? settings.resolveImage?.(node.url) : null;
      const safeResolved =
        resolved &&
        (safeLocalAssetSrc(resolved.src) || (resolved.src.startsWith('https://') && safePublicUrl(resolved.src)));
      if (
        node.type === 'image' &&
        (safeResolved ||
          (settings.allowExternalHttpsImages !== false && node.url.startsWith('https://') && safePublicUrl(node.url)))
      ) {
        if (safeResolved && resolved) {
          node.url = resolved.src;
          sizes.set(resolved.src, resolved);
        }
        if (node.title === 'decorative') node.alt = '';
        result.hasContent = true;
        if (node.alt) readable.push(node.alt);
      } else if (node.type === 'image' && parent && index !== undefined) {
        const label = node.alt || '外部图片来源';
        result.unresolved.push(node.url);
        parent.children[index] = safePublicUrl(node.url)
          ? { type: 'link', url: node.url, children: [{ type: 'text', value: label }] }
          : { type: 'text', value: label };
      } else if (
        node.type === 'link' &&
        !safePublicUrl(node.url, true) &&
        !safePublicUrl(node.url) &&
        !/^#[-\w]+$/.test(node.url)
      )
        node.url = '';
    }
  });
  result.text = readable.join(' ').replace(/\s+/g, ' ').trim();
  result.hasContent ||= !!result.text;
  const html = (await unified().use(remarkRehype).run(tree)) as HtmlRoot;
  const sanitized = (await unified()
    .use(rehypeSanitize, {
      ...defaultSchema,
      clobberPrefix: '',
      attributes: {
        ...defaultSchema.attributes,
        code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./, 'math-inline', 'math-display']],
        h1: ['id'],
        h2: ['id'],
        h3: ['id'],
        h4: ['id'],
        h5: ['id'],
        h6: ['id']
      }
    })
    .run(html)) as HtmlRoot;
  const math = (await unified()
    .use(rehypeKatex, { trust: false, strict: 'error', maxExpand: 1000, maxSize: 20 })
    .run(sanitized)) as HtmlRoot;
  const jobs: (() => Promise<void>)[] = [];
  visit(math, 'element', (node, index, parent) => {
    if (node.tagName === 'img') {
      const size = sizes.get(String(node.properties.src));
      if (Number.isSafeInteger(size?.width) && size!.width! > 0) node.properties.width = size!.width;
      if (Number.isSafeInteger(size?.height) && size!.height! > 0) node.properties.height = size!.height;
      const src = String(node.properties.src);
      const srcset = imageSrcset(src);
      if (srcset) {
        node.properties.src = sizedImage(src, 1200);
        node.properties.srcSet = srcset;
        node.properties.sizes = '(max-width:760px) calc(100vw - 48px), 800px';
      }
      node.properties.loading = 'lazy';
      node.properties.decoding = 'async';
      node.properties.referrerPolicy = 'no-referrer';
    }
    if (node.tagName === 'table' && parent && index !== undefined) {
      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['table-scroll'], tabIndex: 0, role: 'region', ariaLabel: '表格，可横向滚动' },
        children: [node]
      };
      return 'skip';
    }
    if (node.tagName !== 'pre' || !parent || index === undefined) return;
    const code = node.children[0];
    if (code?.type !== 'element' || code.tagName !== 'code') return;
    const source = code.children
      .map((c) => (c.type === 'text' ? c.value : ''))
      .join('')
      .replace(/\n$/, '');
    const classes = String(code.properties.className ?? '');
    const lang = /language-([\w+-]+)/.exec(classes)?.[1] ?? 'text';
    if (lang === 'mermaid') {
      parent.children[index] = {
        type: 'element',
        tagName: 'figure',
        properties: { className: ['mermaid-block'] },
        children: [
          {
            type: 'element',
            tagName: 'figcaption',
            properties: {},
            children: [{ type: 'text', value: '图表：加载后显示；失败时可查看源码' }]
          },
          {
            type: 'element',
            tagName: 'details',
            properties: {},
            children: [
              {
                type: 'element',
                tagName: 'summary',
                properties: {},
                children: [{ type: 'text', value: '查看图表源码' }]
              },
              node
            ]
          }
        ]
      };
    } else
      jobs.push(() =>
        codeToHtml(source, {
          lang: Object.hasOwn(bundledLanguages, lang) ? lang : 'text',
          theme: 'github-light',
          transformers: []
        }).then((value) => {
          parent.children[index] = { type: 'raw', value } as unknown as typeof node;
        })
      );
  });
  for (const job of jobs) await job();
  result.html = unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(math);
  if (Buffer.byteLength(result.html) > 4 * 1024 * 1024) throw new Error('渲染结果超过 4 MiB');
  return result;
}
