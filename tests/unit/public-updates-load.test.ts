import type { Pool } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ query: vi.fn(), getDb: vi.fn() }));
vi.mock('$lib/server/db/client', () => ({ getDb: database.getDb }));
vi.mock('$lib/server/public-queries', () => import('../../src/lib/server/public-queries'));

import { load } from '../../src/routes/(public)/updates/+page.server';

function loadPage(query = '') {
  return load({ url: new URL(`https://site.example/updates${query}`) } as Parameters<typeof load>[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  database.getDb.mockReturnValue({ query: database.query } as unknown as Pool);
  database.query.mockResolvedValue({ rows: [{ total: '0', items: [] }] });
});

describe('recent updates route page boundary', () => {
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '10001'])(
    'rejects page=%s as HTTP 400 before database access',
    async (page) => {
      await expect(loadPage(`?page=${page}`)).rejects.toMatchObject({ status: 400 });
      expect(database.getDb).not.toHaveBeenCalled();
      expect(database.query).not.toHaveBeenCalled();
    }
  );

  it.each([
    { query: '', page: 1, offset: 0 },
    { query: '?page=2', page: 2, offset: 20 },
    { query: '?page=10000', page: 10000, offset: 199980 }
  ])('loads page $page with its original pagination offset', async ({ query, page, offset }) => {
    await expect(loadPage(query)).resolves.toEqual({ page, total: 0, items: [] });
    expect(database.query).toHaveBeenCalledOnce();
    expect(database.query).toHaveBeenCalledWith(expect.any(String), [offset]);
  });

  it('preserves a real database failure instead of classifying it as bad input', async () => {
    const failure = new Error('database unavailable');
    database.query.mockRejectedValue(failure);
    await expect(loadPage('?page=2')).rejects.toBe(failure);
  });
});
