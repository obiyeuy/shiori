import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({ getPublicUpdates: vi.fn() }));
vi.mock('$lib/server/public-queries', () => ({ getPublicUpdates: dependencies.getPublicUpdates }));

import { load } from '../../src/routes/(public)/updates/+page.server';

function loadPage(query = '') {
  return load({ url: new URL(`https://site.example/updates${query}`) } as Parameters<typeof load>[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getPublicUpdates.mockImplementation(async (page: number) => ({ page, total: 0, items: [] }));
});

describe('recent updates route page boundary', () => {
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '10001'])(
    'rejects page=%s as HTTP 400 before reading the content index',
    async (page) => {
      await expect(loadPage(`?page=${page}`)).rejects.toMatchObject({ status: 400 });
      expect(dependencies.getPublicUpdates).not.toHaveBeenCalled();
    }
  );

  it.each([
    { query: '', page: 1 },
    { query: '?page=2', page: 2 },
    { query: '?page=10000', page: 10000 }
  ])('loads page $page from the content index', async ({ query, page }) => {
    await expect(loadPage(query)).resolves.toEqual({ page, total: 0, items: [] });
    expect(dependencies.getPublicUpdates).toHaveBeenCalledExactlyOnceWith(page);
  });

  it('preserves a real index failure instead of classifying it as bad input', async () => {
    const failure = new Error('content index unavailable');
    dependencies.getPublicUpdates.mockRejectedValue(failure);
    await expect(loadPage('?page=2')).rejects.toBe(failure);
  });
});
