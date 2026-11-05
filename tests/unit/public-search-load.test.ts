import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchPageHref } from '../../src/lib/components/public/search-layout';

const dependencies = vi.hoisted(() => ({
  getDb: vi.fn(),
  searchPublic: vi.fn(),
  publicTags: vi.fn(),
  siteIdentity: vi.fn(),
  runtimeConfigFromEnv: vi.fn()
}));

vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/search/query', () => ({ searchPublic: dependencies.searchPublic }));
vi.mock('$lib/server/public-queries', () => ({
  publicTags: dependencies.publicTags,
  currentPublic: 'published_content'
}));
vi.mock('$lib/server/workspace/identity', () => ({ siteIdentity: dependencies.siteIdentity }));
vi.mock('$lib/server/config', () => ({ runtimeConfigFromEnv: dependencies.runtimeConfigFromEnv }));

import { load } from '../../src/routes/search/+page.server';

const database = { query: vi.fn() };
const searchResult = { terms: ['test'], total: 1, page: 1, items: [], error: null };
type LoadResult = Exclude<Awaited<ReturnType<typeof load>>, void>;

async function loadPage(query = ''): Promise<LoadResult> {
  return (await load({
    url: new URL(`https://site.example/search${query}`),
    setHeaders: vi.fn()
  } as unknown as Parameters<typeof load>[0])) as LoadResult;
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.searchPublic.mockResolvedValue(searchResult);
  dependencies.publicTags.mockResolvedValue([]);
  dependencies.siteIdentity.mockResolvedValue({ siteName: '测试站' });
  dependencies.runtimeConfigFromEnv.mockReturnValue({ publicSiteUrl: 'https://canonical.example' });
  database.query.mockResolvedValue({ rowCount: 0 });
});

describe('public search route page boundary', () => {
  it('publishes the configured canonical origin with the current site identity', async () => {
    const result = await loadPage('?q=test');
    expect(result).toMatchObject({ siteUrl: 'https://canonical.example', identity: { siteName: '测试站' } });
  });
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '10001'])(
    'rejects page=%s as HTTP 400 before search and database access',
    async (page) => {
      await expect(loadPage(`?q=test&page=${page}`)).rejects.toMatchObject({
        status: 400,
        body: { message: '无效页码' }
      });
      expect(dependencies.getDb).not.toHaveBeenCalled();
      expect(dependencies.searchPublic).not.toHaveBeenCalled();
      expect(dependencies.publicTags).not.toHaveBeenCalled();
      expect(dependencies.siteIdentity).not.toHaveBeenCalled();
      expect(database.query).not.toHaveBeenCalled();
    }
  );

  it('keeps an empty query on the default page', async () => {
    const result = await loadPage();
    expect(result.input).toEqual({ q: '', type: [], tag: [], page: 1 });
    expect(result.result).toBe(searchResult);
    expect(dependencies.searchPublic).toHaveBeenCalledWith(database, { q: '', type: [], tag: [], page: 1 });
    expect(dependencies.publicTags).toHaveBeenCalledOnce();
    expect(dependencies.siteIdentity).toHaveBeenCalledOnce();
  });

  it('keeps valid page two and its search result', async () => {
    const result = await loadPage('?q=test&page=2');
    expect(result.input).toEqual({ q: 'test', type: [], tag: [], page: 2 });
    expect(result.result).toBe(searchResult);
    expect(dependencies.searchPublic).toHaveBeenCalledWith(database, { q: 'test', type: [], tag: [], page: 2 });
  });

  it('hides sensitive details from unknown Error failures and preserves retry conditions', async () => {
    dependencies.searchPublic.mockRejectedValue(new Error('postgres://admin:secret@example.internal:5432/site'));
    const result = await loadPage('?q=test&type=article&type=tool&tag=123e4567-e89b-12d3-a456-426614174000&page=2');
    expect(result.result).toEqual({
      terms: [],
      total: null,
      page: 2,
      items: [],
      error: '搜索服务暂不可用，请保留条件后重试。'
    });
    expect(result.input).toEqual({
      q: 'test',
      type: ['article', 'tool'],
      tag: ['123e4567-e89b-12d3-a456-426614174000'],
      page: 2
    });
    expect(searchPageHref(result.input, result.result.page)).toBe(
      '/search?q=test&type=article&type=tool&tag=123e4567-e89b-12d3-a456-426614174000&page=2'
    );
  });

  it('hides details from non-Error failures and keeps the requested page', async () => {
    dependencies.searchPublic.mockRejectedValue('database password leaked');
    const result = await loadPage('?q=test&page=3');
    expect(result.result).toEqual({
      terms: [],
      total: null,
      page: 3,
      items: [],
      error: '搜索服务暂不可用，请保留条件后重试。'
    });
  });

  it.each(['搜索词最多 100 个字符', '最多输入 8 个查询片段', '无效内容类型', '无效标签'])(
    'keeps known search validation message: %s',
    async (message) => {
      dependencies.searchPublic.mockRejectedValue(new Error(message));
      const result = await loadPage('?q=test&page=2');
      expect(result.result).toEqual({ terms: [], total: null, page: 2, items: [], error: message });
    }
  );

  it('uses a safe identity fallback when getDb throws synchronously', async () => {
    dependencies.getDb
      .mockImplementationOnce(() => database)
      .mockImplementationOnce(() => database)
      .mockImplementationOnce(() => database)
      .mockImplementation(() => {
        throw new Error('database credentials leaked');
      });
    const result = await loadPage('?q=test&page=2');
    expect(result.result).toBe(searchResult);
    expect(result.identity).toEqual({ siteName: '个人综合站' });
  });
});
