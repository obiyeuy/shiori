import { describe, expect, it, vi } from 'vitest';
import { contextSnippet, highlightSegments } from '../../src/lib/search/text';

describe('plain search highlighting', () => {
  it('matches mixed language, literal punctuation and overlapping terms without building markup', () => {
    const source = '<script>alert(1)</script> 中文 Ｃ＋＋ Node.js &amp;';
    const parts = highlightSegments(source, ['中文', 'c++', 'node.js', '<script>', 'script', '']);
    expect(parts.map((part) => part.text).join('')).toBe(source);
    expect(parts.filter((part) => part.matched).map((part) => part.text)).toEqual([
      '<script>',
      'script',
      '中文',
      'Ｃ＋＋',
      'Node.js'
    ]);
    expect(highlightSegments('ababa', ['aba'])).toEqual([{ text: 'ababa', matched: true }]);
  });
  it.each([
    ['café', 'Cafe\u0301'],
    ['한', '한'],
    ['office', 'oﬃce'],
    ['😀', '😀']
  ])('retains original graphemes for %s', (term, text) => {
    expect(highlightSegments(text, [term])).toEqual([{ text, matched: true }]);
  });
  it('clips around a distant hit, keeps complete emoji and limits unmatched summaries', () => {
    const source = '😀'.repeat(300) + 'Node.js 中文' + '尾'.repeat(300);
    const snippet = contextSnippet(source, ['node.js', '中文']);
    expect(snippet).toContain('Node.js 中文');
    expect(snippet.startsWith('…')).toBe(true);
    expect(snippet.endsWith('…')).toBe(true);
    expect([...snippet]).toHaveLength(162);
    expect(snippet).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
    expect(contextSnippet('无匹配', ['missing'])).toBe('');
    expect([...contextSnippet('字'.repeat(1000), [], false)]).toHaveLength(161);
    expect(highlightSegments('', ['a'])).toEqual([]);
    expect(highlightSegments('<img src=x onerror=alert(1)>', [])).toEqual([
      { text: '<img src=x onerror=alert(1)>', matched: false }
    ]);
  });

  it('skips full grapheme segmentation when a large document has no matching snippet terms', () => {
    const spy = vi.spyOn(Intl.Segmenter.prototype, 'segment');
    try {
      const large = '正文内容 '.repeat(20_000);
      expect(contextSnippet(large, ['不存在的关键词'])).toBe('');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
