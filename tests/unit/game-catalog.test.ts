import { existsSync, readdirSync, readFileSync } from 'node:fs';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { gameBySlug, gameCategories, gameNumber, games } from '../../src/lib/games/catalog';
import { sitemapDocument } from '../../src/lib/server/public-feed';

const routes = 'src/routes/(public)/games';

describe('game catalog', () => {
  it('lists every standalone game route exactly once', () => {
    const slugs = games.map((game) => game.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const folders = readdirSync(routes, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(folders.sort()).toEqual(slugs.slice().sort());
    for (const slug of slugs) expect(existsSync(`${routes}/${slug}/+page.svelte`), slug).toBe(true);
  });

  it('groups games by category in display order and numbers them', () => {
    const order = gameCategories.map((category) => category.id);
    const positions = games.map((game) => order.indexOf(game.category));
    expect(positions).toEqual(positions.slice().sort((a, b) => a - b));
    expect(gameNumber(games[0].slug)).toBe('01');
    expect(gameNumber(games.at(-1)!.slug)).toBe(String(games.length).padStart(2, '0'));
    expect(gameBySlug('2048').title).toBe('2048');
    expect(() => gameBySlug('missing')).toThrow();
  });

  it('lists the playroom and every game in the sitemap', async () => {
    const pool = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) } as unknown as Pool;
    const sitemap = await sitemapDocument(pool, 'https://site.example');
    expect(sitemap).toContain('<loc>https://site.example/games</loc>');
    for (const game of games) expect(sitemap).toContain(`<loc>https://site.example/games/${game.slug}</loc>`);
  });

  it('gives each game a cover and runs every page outside the public site chrome', () => {
    const cover = readFileSync('src/lib/components/public/games/GameCover.svelte', 'utf8');
    for (const game of games) expect(cover, game.slug).toContain(`'${game.slug}'`);
    const layout = readFileSync('src/routes/+layout.svelte', 'utf8');
    expect(layout).toContain("startsWith('/(public)/games/')");
  });
});
