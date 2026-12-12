import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse, type AST } from 'svelte/compiler';

const layoutPath = 'src/lib/components/public/PublicFooter.svelte';
// Read-only red check: use HEAD without reverting protected working-tree changes.
const layout =
  process.env.PUBLIC_FOOTER_BASELINE === 'HEAD'
    ? execFileSync('git', ['show', `HEAD:${layoutPath}`], { encoding: 'utf8' })
    : readFileSync(resolve(layoutPath), 'utf8');
const player = readFileSync(resolve('src/lib/components/public/MusicPlayer.svelte'), 'utf8');

// All current matching selectors have equal specificity. Traverse every matching
// media block in source order, including rules following the first mobile block.
function* declarations(source: string, selector: string, width: number) {
  function* visit(nodes: AST.CSS.Node[]): Generator<AST.CSS.Declaration> {
    for (const node of nodes) {
      if (node.type === 'Atrule' && node.name === 'media' && node.block) {
        const limit = node.prelude.match(/^\((max|min)-width:\s*(\d+)px\)$/);
        if (limit && (limit[1] === 'max' ? width <= Number(limit[2]) : width >= Number(limit[2])))
          yield* visit(node.block.children);
      }
      if (
        node.type === 'Rule' &&
        node.prelude.children.some((item) => source.slice(item.start, item.end).trim() === selector)
      ) {
        for (const declaration of node.block.children) if (declaration.type === 'Declaration') yield declaration;
      }
    }
  }
  yield* visit(parse(source, { modern: true }).css?.children ?? []);
}

function cssTokens(value: string) {
  const tokens: string[] = [];
  let token = '';
  let depth = 0;
  for (const character of value.trim()) {
    if (character === '(') depth += 1;
    if (character === ')') depth -= 1;
    if (/\s/.test(character) && depth === 0) {
      if (token) {
        tokens.push(token);
        token = '';
      }
    } else token += character;
  }
  if (token) tokens.push(token);
  return tokens;
}

function finalFooterPaddingBottom(source: string, width: number) {
  let paddingBottom = '';
  for (const { property, value } of declarations(source, '.footer-inner', width)) {
    if (property === 'padding-bottom') paddingBottom = value;
    if (property === 'padding') {
      const values = cssTokens(value);
      if (values.length === 1) paddingBottom = values[0];
      if (values.length === 2) paddingBottom = values[0];
      if (values.length === 3) paddingBottom = values[2];
      if (values.length === 4) paddingBottom = values[2];
    }
  }
  return paddingBottom;
}

function finalFooterLinkMinHeight(source: string, width: number) {
  let minHeight = '';
  for (const { property, value } of declarations(source, '.footer-inner nav a', width)) {
    if (property === 'min-height') minHeight = value;
  }
  return minHeight;
}

describe('mobile public footer spacing', () => {
  it.each([320, 375, 480, 767])('keeps the final mobile padding-bottom at %ipx after shorthand cascade', (width) => {
    expect(finalFooterPaddingBottom(layout, width)).toBe('calc(110px + env(safe-area-inset-bottom))');
  });

  it.each([768, 1440])('retains the desktop footer spacing at %ipx', (width) => {
    expect(finalFooterPaddingBottom(layout, width)).toBe('24px');
  });

  it.each([320, 375, 480, 767])('gives mobile footer links a 44px touch target at %ipx', (width) => {
    expect(finalFooterLinkMinHeight(layout, width)).toBe('44px');
  });

  it('keeps the compact player fixed above the safe area on mobile', () => {
    const style = Object.fromEntries(
      [...declarations(player, '.music-player', 375)].map(({ property, value }) => [property, value])
    );
    expect(style.position).toBe('fixed');
    expect(style.inset).toBe('auto 10px calc(10px + env(safe-area-inset-bottom))');
  });
});
