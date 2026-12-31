import { parseHTML } from 'linkedom';
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/lib/server/markdown/render';
import { healthReferences } from '../../src/lib/server/operations/health-references';
import { contextSnippet, highlightSegments } from '../../src/lib/search/text';
import { seededRandom } from '../helpers/seeded-random';

const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });
const characters = (text: string) => Array.from(segmenter.segment(text), (part) => part.segment);
const tokens = [
  '中文',
  'Ａ',
  'ﬃ',
  'e\u0301',
  '한',
  '👩🏽‍💻',
  '😀',
  'İ',
  '\u202e',
  '<script>',
  '&',
  '[]',
  '.*',
  '(a+)+$',
  '\\',
  '"',
  "'",
  '\u0000',
  '\ud800',
  '\udfff'
];

function expectedHighlights(text: string, terms: string[]) {
  const graphemes = characters(text),
    normalized = graphemes.map((value) => value.normalize('NFKC').toLowerCase());
  const whole = normalized.join(''),
    boundaries = [0];
  for (const value of normalized) boundaries.push(boundaries.at(-1)! + value.length);
  const matched = graphemes.map(() => false);
  for (const term of terms) {
    const needle = term.normalize('NFKC').toLowerCase();
    if (!needle) continue;
    for (let start = 0; start + needle.length <= whole.length; start++)
      if (whole.slice(start, start + needle.length) === needle)
        for (let index = 0; index < graphemes.length; index++)
          if (boundaries[index] < start + needle.length && boundaries[index + 1] > start) matched[index] = true;
  }
  const result: { text: string; matched: boolean }[] = [];
  for (let index = 0; index < graphemes.length; index++) {
    const last = result.at(-1);
    if (last?.matched === matched[index]) last.text += graphemes[index];
    else result.push({ text: graphemes[index], matched: matched[index] });
  }
  return result;
}

function expectInertHtml(html: string) {
  const { document } = parseHTML(`<html><body>${html}</body></html>`);
  expect(document.querySelectorAll('script,iframe,object,embed,base,meta,link,form')).toHaveLength(0);
  for (const element of document.querySelectorAll('*'))
    for (const attribute of element.attributes) {
      expect(attribute.name).not.toMatch(/^on/i);
      if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(attribute.name))
        expect(attribute.value.replace(/[\s\u0000-\u001f]/g, '')).not.toMatch(/^(?:javascript|vbscript|data):/i);
      if (attribute.name === 'style') expect(attribute.value).not.toMatch(/expression\s*\(|url\s*\(/i);
    }
  return document;
}

describe('deterministic Markdown and search properties', () => {
  it.each([
    'constructor',
    '__proto__',
    'toString',
    'toLocaleString',
    'valueOf',
    'hasOwnProperty',
    'isPrototypeOf',
    'propertyIsEnumerable',
    '__defineGetter__',
    '__defineSetter__',
    '__lookupGetter__',
    '__lookupSetter__',
    'unknown-language'
  ])('falls back to plain text for prototype-named or unknown fence language %s', async (lang) => {
    const source = '<script>untrusted()</script>';
    const result = await renderMarkdown(`\`\`\`${lang}\n${source}\n\`\`\``);
    expect(result.html).toBe((await renderMarkdown(`\`\`\`text\n${source}\n\`\`\``)).html);
    expect(result.html).toContain('untrusted()');
    expectInertHtml(result.html);
    const known = await renderMarkdown('```js\nconst answer = 42;\n```');
    expect(known.html).toContain('answer');
    expect(known.html).not.toBe((await renderMarkdown('```text\nconst answer = 42;\n```')).html);
    expectInertHtml(known.html);
  });

  it('compares source heading anchors while retaining footnote headings and excluding the generated footnote label', async () => {
    const source = '# 标题\n\n## 正文\n\n脚注[^note]\n\n[^note]: 脚注正文\n\n    ### 脚注标题';
    const rendered = await renderMarkdown(source, { stripFirstH1: true });
    const document = expectInertHtml(rendered.html);
    expect(document.querySelector('#footnote-label')).not.toBeNull();
    expect(Array.from(document.querySelectorAll('[id^="heading-"]'), (node) => node.id)).toEqual([
      'heading-1',
      'heading-2'
    ]);
    expect(rendered.toc.map((heading) => heading.text)).toEqual(['正文', '脚注标题']);
    expect(new Set(rendered.toc.map((heading) => heading.id))).toEqual(healthReferences(source).anchors);
  });

  it.each([0x191, 0x729, 0xe33])(
    'keeps renderer and health heading anchors identical across 48 adversarial documents, seed %i',
    async (seed) => {
      const random = seededRandom(seed);
      const pick = <T>(values: readonly T[]) => values[Math.floor(random() * values.length)];
      const dangerous = [
        'javascript:untrusted()',
        'data:text/html,<script>untrusted()</script>',
        'JaVaScRiPt:untrusted()',
        'javascript&#58;untrusted()',
        'https://example.com/safe'
      ];
      const headings = [
        '中文 👩🏽‍💻',
        '**粗体** 与 `代码`',
        '引用 [标题][ref]',
        '$x^2$ 公式',
        '<img src=x onerror=untrusted()>',
        'e\u0301 Ａ ﬃ',
        '长标题'.repeat(300)
      ];
      for (let iteration = 0; iteration < 48; iteration++) {
        const title = pick([undefined, '', '标题', '其他标题', '   ']);
        const leading = pick(['# 标题', '# **标题**', '# 其他标题', '#', '引言', '> # 引用内标题']);
        const definitions = pick([
          '',
          '[first]: /notes/target\n\n',
          '[first]: /notes/target\n[second]: assets/image.png\n\n'
        ]);
        const blocks = Array.from({ length: 3 + Math.floor(random() * 5) }, (_, index) =>
          pick([
            `${'#'.repeat(2 + Math.floor(random() * 5))} ${pick(headings)}`,
            `- 列表 ${index}\n  - 子列表\n    - 第三层 $x + 1$\n\n      ### 列表内标题`,
            `> 引用\n>\n> ## ${pick(headings)}`,
            `\`\`\`${pick(['text', 'js', 'unknown-language', 'mermaid'])}\n${pick(['<script>untrusted()</script>', '# 代码内标题', 'graph TD; A-->B;'])}\n\`\`\``,
            `$\\href{javascript:untrusted()}{x}$ $\\htmlClass{untrusted}{x}$ $x_{${index}}$`,
            `<svg onload="untrusted()"><script>untrusted()</script></svg>\n\n<a href="javascript:untrusted()">标签</a>`,
            `[链接](${pick(dangerous)}) ![图片](${pick(dangerous)}) [引用][ref] ![引用图][image]`,
            '| 标题 | 值 |\n| --- | --- |\n| `<img onerror=untrusted()>` | **正文** |',
            `脚注[^note-${iteration}-${index}]\n\n[^note-${iteration}-${index}]: 脚注正文\n\n    ### 脚注标题`
          ])
        );
        const source = `${definitions}${leading}\n\n${blocks.join('\n\n')}\n\n[ref]: ${pick(dangerous)}\n[image]: ${pick(dangerous)}\n`;
        const rendered = await renderMarkdown(source, { stripFirstH1: !title, stripMatchingH1: title });
        const document = expectInertHtml(rendered.html);
        const actual = new Set(
          Array.from(
            document.querySelectorAll(
              'h1[id^="heading-"],h2[id^="heading-"],h3[id^="heading-"],h4[id^="heading-"],h5[id^="heading-"],h6[id^="heading-"]'
            ),
            (node) => node.id
          )
        );
        expect(actual, `seed ${seed}, document ${iteration}`).toEqual(healthReferences(source, title).anchors);
        expect(actual).toEqual(new Set(rendered.toc.map((heading) => heading.id)));
        expect(actual.size).toBe(rendered.toc.length);
        expect(rendered.toc.map((heading) => heading.id)).toEqual(
          rendered.toc.map((_, index) => `heading-${index + 1}`)
        );
      }
    }
  );

  it.each([0x512, 0x921, 0xe34])('matches a grapheme interval oracle for 256 arbitrary queries, seed %i', (seed) => {
    const random = seededRandom(seed);
    for (let iteration = 0; iteration < 256; iteration++) {
      const text = Array.from(
        { length: Math.floor(random() * 45) },
        () => tokens[Math.floor(random() * tokens.length)]
      ).join('');
      const terms = Array.from({ length: Math.floor(random() * 7) }, () =>
        random() < 0.5
          ? tokens[Math.floor(random() * tokens.length)]
          : text.slice(Math.floor(random() * (text.length + 1)), Math.floor(random() * (text.length + 1)))
      );
      const segments = highlightSegments(text, [...terms, ...terms, '']);
      expect(segments, `seed ${seed}, query ${iteration}`).toEqual(expectedHighlights(text, terms));
      expect(segments.map((part) => part.text).join('')).toBe(text);
      expect(highlightSegments(text, [...terms].reverse())).toEqual(segments);
      const snippet = contextSnippet(text, terms, false);
      expect(characters(snippet).length).toBeLessThanOrEqual(162);
      const cleaned = text.replace(/\s+/gu, ' ').trim();
      expect(cleaned).toContain(snippet.replace(/^…|…$/g, ''));
      const matches = terms.filter(Boolean).some((term) =>
        characters(cleaned)
          .map((value) => value.normalize('NFKC').toLowerCase())
          .join('')
          .includes(term.normalize('NFKC').toLowerCase())
      );
      if (!matches) expect(contextSnippet(text, terms)).toBe('');
    }
  });

  it('handles dense overlapping literal queries without a regular expression or extra HTML', () => {
    const text = 'a'.repeat(24000) + '<img src=x onerror=untrusted()>[.*](a+)+$';
    const terms = ['a'.repeat(12000), '(a+)+$', '[.*]', '<img', '\\', '.*'];
    const segments = highlightSegments(text, terms);
    expect(segments.map((part) => part.text).join('')).toBe(text);
    expect(segments[0]).toEqual({ text: 'a'.repeat(24000) + '<img', matched: true });
    expect(contextSnippet('👩🏽‍💻'.repeat(300) + '命中' + '尾'.repeat(300), ['命中'])).toContain('命中');
  });
});
