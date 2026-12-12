import { builtinTools } from '../content/builtin-tools.js';
import { games } from '../games/catalog.js';
import { getContentStore, type ContentStore } from './content/store.js';
import { publicTags, publicSeries } from './public-queries.js';
import { publicHref } from '../content/public.js';
import { escapeHtml } from './search/normalize.js';
export async function rssDocument(origin: string, store: ContentStore = getContentStore()): Promise<string> {
  const rows = (await store.getSnapshot()).documents
    .map((doc) => doc.row)
    .filter((row) => ['article', 'note', 'moment', 'project'].includes(row.type))
    .slice(0, 50);
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>个人综合站</title><link>${escapeHtml(origin)}</link><description>公开内容更新</description>${rows.map((r) => `<item><guid isPermaLink="false">${escapeHtml(r.rss_id)}</guid><title>${escapeHtml(r.title || r.summary)}</title><link>${escapeHtml(origin + publicHref(r.type, r.slug))}</link><description>${escapeHtml(r.summary)}</description><pubDate>${new Date(r.first_published_at).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
}
export async function sitemapDocument(origin: string, store: ContentStore = getContentStore()): Promise<string> {
  const rows = (await store.getSnapshot()).documents.map((doc) => doc.row);
  const [tags, series, collections] = await Promise.all([
    publicTags(store),
    publicSeries('series', store),
    publicSeries('collection', store)
  ]);
  const urls = [
    '/',
    '/articles',
    '/notes',
    '/moments',
    '/projects',
    '/resources',
    '/about',
    '/privacy',
    '/tags',
    '/series',
    '/collections',
    '/updates',
    '/tools',
    ...builtinTools.map((tool) => tool.href),
    '/games',
    ...games.map((game) => `/games/${game.slug}`),
    ...rows.map((r) => publicHref(r.type, r.slug)),
    ...tags.map((t) => `/tags/${encodeURIComponent(t.id)}`),
    ...series.map((s) => `/series/${encodeURIComponent(s.id)}`),
    ...collections.map((s) => `/collections/${encodeURIComponent(s.id)}`)
  ];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((p) => `<url><loc>${escapeHtml(origin + p)}</loc></url>`).join('')}</urlset>`;
}
