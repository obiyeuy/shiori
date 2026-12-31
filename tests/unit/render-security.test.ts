import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/lib/server/markdown/render';
import { highlightSegments } from '../../src/lib/search/text';

describe('bounded Markdown rendering', () => {
  it.each([
    ['$' + 'x'.repeat(8193) + '$', '公式超过渲染预算'],
    ['```math\n' + 'x'.repeat(8193) + '\n```', '公式超过渲染预算'],
    [Array.from({ length: 129 }, () => '$x$').join('\n\n'), '公式超过渲染预算'],
    ['```text\n' + 'x'.repeat(65537) + '\n```', '代码超过渲染预算'],
    ['```mermaid\n' + 'A-->B;'.repeat(3000) + '\n```', '图表超过渲染预算'],
    ['x'.repeat(1024 * 1024 + 1), '正文超过 1 MiB'],
    ['[x](https://example.com) '.repeat(11000), '正文结构过于复杂']
  ])('rejects amplification before expensive rendering case %#', async (source, message) => {
    await expect(renderMarkdown(source)).rejects.toThrow(message);
  });
  it('keeps raw markup inert and disallows trusted KaTeX commands and unsafe links', async () => {
    const result = await renderMarkdown(String.raw`<img src=x onerror=alert(1)><script>alert(1)</script>

[x](javascript:alert(1)) [y](data:text/html,test)

$\href{javascript:alert(1)}{x}$ $\htmlClass{attack}{x}$ $\includegraphics{https://evil.test/a.png}$`);
    expect(result.html).not.toMatch(/<script|<img|href="(?:javascript|data):|class="attack"/i);
    expect(result.html).toContain('&#x3C;script>');
  });
  it('treats regex operators and script markup as literal search text under dense overlapping matches', () => {
    const source = 'a'.repeat(20000) + '<script>alert(1)</script> (a+)+$ [.*]';
    const parts = highlightSegments(source, ['a'.repeat(10000), '<script>', '(a+)+$', '[.*]', 'a'.repeat(10000)]);
    expect(parts.map((part) => part.text).join('')).toBe(source);
    expect(parts[0]).toEqual({ text: 'a'.repeat(20000) + '<script>', matched: true });
    expect(parts.filter((part) => part.matched).map((part) => part.text)).toContain('(a+)+$');
  });

  it('rejects resolved local image paths with encoded traversal or control characters', async () => {
    for (const bad of [
      '/content-assets/articles/a/%2e%2e/b.png',
      '/content-assets/articles/a/%00.png',
      '/content-assets/articles/a/\x7f.png'
    ]) {
      const rendered = await renderMarkdown('![图](pic.png)', {
        resolveImage: () => ({ src: bad })
      });
      expect(rendered.html).not.toContain('<img');
      expect(rendered.unresolved).toEqual(['pic.png']);
    }
  });
});
