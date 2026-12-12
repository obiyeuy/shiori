import { normalizeSearch, searchTerms, buildSnippet, escapeHtml } from './normalize.js';
import { publicPaths, type PublicCard } from '../../content/public.js';
import { publicCard, validatePage, validateTags } from '../public-queries.js';
import { getContentStore, type ContentStore } from '../content/store.js';
export type SearchInput = { q: string; type?: string[]; tag?: string[]; page?: number };
export type SearchPage = {
  terms: string[];
  total: number | null;
  page: number;
  items: (PublicCard & { snippet: string })[];
  error: string | null;
};
function highlight(snippet: string, terms: string[]): string {
  // Match before HTML escaping so entities and untrusted source never become markup.
  const decoded = snippet.replace(
    /&(amp|lt|gt|quot|#39);/g,
    (_, entity: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]!
  );
  const segments = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(decoded)].map(
    (item) => item.segment
  );
  const offsets: number[] = [];
  const normalized = segments
    .map((segment, index) => {
      const value = segment.normalize('NFKC').toLowerCase();
      for (let i = 0; i < value.length; i++) offsets.push(index);
      return value;
    })
    .join('');
  const marked = new Set<number>();
  for (const term of terms) {
    let from = 0,
      at: number;
    while ((at = normalized.indexOf(term, from)) !== -1) {
      for (let i = offsets[at]; i <= offsets[at + term.length - 1]; i++) marked.add(i);
      from = at + term.length;
    }
  }
  return segments
    .map(
      (segment, index) =>
        `${marked.has(index) && !marked.has(index - 1) ? '<mark>' : ''}${escapeHtml(segment)}${marked.has(index) && !marked.has(index + 1) ? '</mark>' : ''}`
    )
    .join('');
}
export async function searchPublic(input: SearchInput, store: ContentStore = getContentStore()): Promise<SearchPage> {
  const query = normalizeSearch(input.q),
    terms = searchTerms(query),
    page = validatePage(input.page ?? 1);
  const types = [...new Set(input.type ?? [])],
    tags = [...new Set(input.tag ?? [])];
  if (types.some((type) => !Object.hasOwn(publicPaths, type))) throw new Error('无效内容类型');
  validateTags(tags);
  if (!terms.length) return { terms, total: 0, page, items: [], error: null };
  const documents = (await store.getSnapshot()).documents;
  const ranked = documents
    .filter(
      (doc) =>
        (!types.length || types.includes(doc.row.type)) &&
        (!tags.length || tags.some((tag) => doc.row.tag_names?.includes(tag)))
    )
    .map((doc) => ({
      doc,
      scores: [doc.search.title, doc.search.tags, doc.search.summary, doc.search.details, doc.search.body].map(
        (field) => terms.filter((term) => field.includes(term)).length
      )
    }))
    .filter(({ doc }) => terms.every((term) => Object.values(doc.search).some((field) => field.includes(term))));
  ranked.sort((a, b) => {
    for (let i = 0; i < a.scores.length; i++) if (a.scores[i] !== b.scores[i]) return b.scores[i] - a.scores[i];
    return (
      Number(b.doc.search.title.includes(query)) - Number(a.doc.search.title.includes(query)) ||
      +new Date(b.doc.row.first_published_at) - +new Date(a.doc.row.first_published_at) ||
      a.doc.key.localeCompare(b.doc.key)
    );
  });
  return {
    terms,
    total: ranked.length,
    page,
    error: null,
    items: ranked.slice((page - 1) * 20, page * 20).map(({ doc }) => ({
      ...publicCard(doc.row),
      snippet: highlight(
        buildSnippet(doc.row.body_text, terms) ||
          buildSnippet(doc.markdown, terms) ||
          buildSnippet(doc.search.details, terms) ||
          buildSnippet(doc.row.summary, terms) ||
          escapeHtml(doc.row.summary),
        terms
      )
    }))
  };
}
