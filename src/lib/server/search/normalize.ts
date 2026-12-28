export function normalizeSearch(input: string): string {
  const normalized = input.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
  if ([...normalized].length > 100) throw new Error('搜索词最多 100 个字符');
  return normalized;
}
export function searchTerms(input: string): string[] {
  const normalized = normalizeSearch(input);
  const terms = normalized ? normalized.split(' ') : [];
  if (terms.length > 8) throw new Error('最多输入 8 个查询片段');
  return terms;
}
export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>'"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]!
  );
}
export { contextSnippet as buildSnippet } from '../../search/text.js';
