import { builtinTools } from '../content/builtin-tools.js';
import { games } from '../games/catalog.js';
import { getContentStore, type ContentStore } from './content/store.js';
import { publicTags, publicSeries } from './public-queries.js';
import { publicHref } from '../content/public.js';
import { escapeHtml } from './search/normalize.js';

function escapeXml(value: string): string {
  // Strip XML 1.0 illegal control characters and lone UTF-16 surrogates.
  let sanitized = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        sanitized += value[i] + value[i + 1];
        i++;
      }
      continue;
    }
    if (
      (code >= 0xdc00 && code <= 0xdfff) ||
      (code <= 0x1f && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
      code === 0xfffe ||
      code === 0xffff
    ) {
      continue;
    }
    sanitized += value[i];
  }
  return escapeHtml(sanitized);
}

export async function rssDocument(origin: string, store: ContentStore = getContentStore()): Promise<string> {
  const baseOrigin = origin.replace(/\/+$/, '');
  const rows = (await store.getSnapshot()).documents
    .map((doc) => doc.row)
    .filter((row) => ['article', 'note', 'moment', 'project'].includes(row.type))
    .slice(0, 50);
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>个人综合站</title><link>${escapeXml(baseOrigin)}</link><description>公开内容更新</description>${rows.map((r) => `<item><guid isPermaLink="false">${escapeXml(r.rss_id)}</guid><title>${escapeXml(r.title || r.summary)}</title><link>${escapeXml(baseOrigin + publicHref(r.type, r.slug))}</link><description>${escapeXml(r.summary)}</description><pubDate>${new Date(r.first_published_at).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
}
export async function sitemapDocument(origin: string, store: ContentStore = getContentStore()): Promise<string> {
  const baseOrigin = origin.replace(/\/+$/, '');
  const rows = (await store.getSnapshot()).documents.map((doc) => doc.row);
  const [tags, series, collections] = await Promise.all([
    publicTags(store),
    publicSeries('series', store),
    publicSeries('collection', store)
  ]);
  const urls = [
    ...new Set([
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
    ])
  ];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((p) => `<url><loc>${escapeXml(baseOrigin + p)}</loc></url>`).join('')}</urlset>`;
}
