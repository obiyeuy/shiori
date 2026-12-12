import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  rssDocument: vi.fn(),
  sitemapDocument: vi.fn(),
  runtimeConfigFromEnv: vi.fn()
}));

vi.mock('$lib/server/public-feed', () => ({
  rssDocument: dependencies.rssDocument,
  sitemapDocument: dependencies.sitemapDocument
}));
vi.mock('$lib/server/config', () => ({ runtimeConfigFromEnv: dependencies.runtimeConfigFromEnv }));

import { GET as rssGET } from '../../src/routes/rss.xml/+server';
import { GET as sitemapGET } from '../../src/routes/sitemap.xml/+server';

const config = { publicSiteUrl: 'https://site.example' };

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.runtimeConfigFromEnv.mockReturnValue(config);
  dependencies.rssDocument.mockResolvedValue('<rss>fixture</rss>');
  dependencies.sitemapDocument.mockResolvedValue('<urlset>fixture</urlset>');
});

describe('public feed routes', () => {
  it('returns RSS content with a short public cache and preserves generator inputs', async () => {
    const response = await rssGET({} as Parameters<typeof rssGET>[0]);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/rss+xml; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=600');
    expect(await response.text()).toBe('<rss>fixture</rss>');
    expect(dependencies.runtimeConfigFromEnv).toHaveBeenCalledOnce();
    expect(dependencies.rssDocument).toHaveBeenCalledWith('https://site.example');
    expect(dependencies.rssDocument).toHaveBeenCalledTimes(1);
  });

  it('returns sitemap content with a short public cache and preserves generator inputs', async () => {
    const response = await sitemapGET({} as Parameters<typeof sitemapGET>[0]);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/xml; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300, stale-while-revalidate=600');
    expect(await response.text()).toBe('<urlset>fixture</urlset>');
    expect(dependencies.runtimeConfigFromEnv).toHaveBeenCalledOnce();
    expect(dependencies.sitemapDocument).toHaveBeenCalledWith('https://site.example');
    expect(dependencies.sitemapDocument).toHaveBeenCalledTimes(1);
  });
});
