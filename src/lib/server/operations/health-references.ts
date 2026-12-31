import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { visit } from 'unist-util-visit';
import { toString } from 'mdast-util-to-string';
import type { Root, RootContent } from 'mdast';

export const isRemoteReference = (url: string) => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

/** Read references and the same sequential heading anchors used by the public renderer. */
export function healthReferences(markdown: string, title?: string) {
  const tree = unified().use(remarkParse).use(remarkGfm).use(remarkMath).parse(markdown) as Root;
  const pending: { node: Root | RootContent; depth: number }[] = [{ node: tree, depth: 0 }];
  let nodes = 0;
  while (pending.length) {
    const { node, depth } = pending.pop()!;
    if (++nodes > 20000 || depth > 64) throw new Error('正文结构超过体检预算');
    if ('children' in node)
      for (const child of node.children) pending.push({ node: child as RootContent, depth: depth + 1 });
  }
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (node) => {
    definitions.set(node.identifier.toLowerCase(), node.url);
  });
  const images = new Set<string>(),
    links = new Set<string>(),
    anchors = new Set<string>();
  const first = tree.children.findIndex((node) => node.type !== 'definition');
  const leading = tree.children[first];
  if (leading?.type === 'heading' && leading.depth === 1 && (!title || toString(leading).trim() === title.trim()))
    tree.children.splice(first, 1);
  let heading = 0;
  visit(tree, (node) => {
    if (node.type === 'heading') anchors.add(`heading-${++heading}`);
    const url =
      node.type === 'image' || node.type === 'link'
        ? node.url
        : node.type === 'imageReference' || node.type === 'linkReference'
          ? definitions.get(node.identifier.toLowerCase())
          : undefined;
    if (!url || isRemoteReference(url)) return;
    if (node.type === 'image' || node.type === 'imageReference') images.add(url);
    else links.add(url);
  });
  return { images: [...images], links: [...links], anchors };
}
