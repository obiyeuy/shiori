import { it, expect } from 'vitest';
import { normalizeSearch, searchTerms, buildSnippet } from '../../src/lib/server/search/normalize.js';
it('normalizes NFKC/case/whitespace and rejects overlong or excessive terms without truncating', () => {
  expect(normalizeSearch('  Ｐｏｓｔｇｒｅｓｑｌ   中文 ')).toBe('postgresql 中文');
  expect(() => searchTerms('a b c d e f g h i')).toThrow();
  expect(() => normalizeSearch('x'.repeat(101))).toThrow();
});
it('preserves literal punctuation and returns plain contextual text for template rendering', () => {
  expect(searchTerms('C++ C# Node.js pg_trgm % _')).toEqual(['c++', 'c#', 'node.js', 'pg_trgm', '%', '_']);
  expect(buildSnippet('<b>PostgreSQL</b> 中文', ['postgresql'])).toBe('<b>PostgreSQL</b> 中文');
  expect(buildSnippet('没有匹配', ['sql'])).toBe('');
});
it.each([
  ['café', 'Cafe\u0301'],
  ['한', '한'],
  ['office', 'oﬃce']
])('locates normalized %s while retaining the original graphemes', (query, source) => {
  const document = '前文😀 '.repeat(90) + source + ' 后文';
  const snippet = buildSnippet(document, searchTerms(query));
  expect(snippet).toContain(source);
  expect(snippet).toContain('后文');
  expect(snippet).toMatch(/^…/);
});
