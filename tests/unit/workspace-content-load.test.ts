import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  getDb: vi.fn(),
  contents: vi.fn(),
  WorkspaceService: vi.fn(),
  requireOwner: vi.fn()
}));

vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/auth/require-owner', () => ({ requireOwner: dependencies.requireOwner }));
vi.mock('$lib/server/workspace/service', () => ({ WorkspaceService: dependencies.WorkspaceService }));

import { load } from '../../src/routes/workspace/content/+page.server';

const database = { query: vi.fn() };
const contentsResult = { items: [], total: 0 };

type LoadResult = Exclude<Awaited<ReturnType<typeof load>>, void>;

function loadPage(query = ''): Promise<LoadResult> {
  return load({
    url: new URL(`https://site.example/workspace/content${query}`),
    locals: { owner: { userId: 'owner', sessionId: 'session', reauthenticatedAt: new Date() } }
  } as unknown as Parameters<typeof load>[0]) as Promise<LoadResult>;
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.requireOwner.mockReturnValue({ userId: 'owner', sessionId: 'session', reauthenticatedAt: new Date() });
  dependencies.contents.mockImplementation(async ({ page }: { page: number }) => ({ ...contentsResult, page }));
  dependencies.WorkspaceService.mockImplementation(function () {
    return { contents: dependencies.contents };
  });
  database.query.mockResolvedValue({ rows: [{ id: 'tag-id', name: '测试' }] });
});

describe('workspace content route page boundary', () => {
  it.each(['0', '-1', '1.5', 'NaN', 'Infinity', '10001'])(
    'rejects page=%s as HTTP 400 before database access',
    async (page) => {
      await expect(loadPage(`?page=${page}`)).rejects.toMatchObject({ status: 400, body: { message: '筛选条件无效' } });
      expect(dependencies.getDb).not.toHaveBeenCalled();
      expect(database.query).not.toHaveBeenCalled();
      expect(dependencies.WorkspaceService).not.toHaveBeenCalled();
      expect(dependencies.contents).not.toHaveBeenCalled();
    }
  );

  it('keeps valid page two and runs tags before contents with the complete filter', async () => {
    const result = await loadPage(
      '?type=note&published=no&archived=yes&schedule=none&editing=changed&tag=tag-id&q=hello&page=2'
    );
    expect(result).toEqual({
      tags: [{ id: 'tag-id', name: '测试' }],
      ...contentsResult,
      page: 2,
      filter: {
        type: 'note',
        published: 'no',
        archived: 'yes',
        schedule: 'none',
        editing: 'changed',
        tags: ['tag-id'],
        q: 'hello',
        page: 2
      }
    });
    expect(dependencies.contents).toHaveBeenCalledWith({
      type: 'note',
      published: 'no',
      archived: 'yes',
      schedule: 'none',
      editing: 'changed',
      tags: ['tag-id'],
      q: 'hello',
      page: 2
    });
    expect(database.query).toHaveBeenCalledWith('SELECT id,name FROM tags WHERE deleted_at IS NULL ORDER BY name');
    expect(database.query.mock.invocationCallOrder[0]).toBeLessThan(dependencies.contents.mock.invocationCallOrder[0]);
  });

  it('uses page one when page is omitted', async () => {
    await expect(loadPage()).resolves.toMatchObject({ filter: { page: 1 } });
    expect(dependencies.contents).toHaveBeenCalledWith(expect.objectContaining({ page: 1 }));
  });
});
