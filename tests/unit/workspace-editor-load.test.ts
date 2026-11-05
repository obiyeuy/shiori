import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  getDb: vi.fn(),
  EditorService: vi.fn(),
  requireOwner: vi.fn()
}));

vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/content/editor', () => ({ EditorService: dependencies.EditorService }));
vi.mock('$lib/server/auth/require-owner', () => ({ requireOwner: dependencies.requireOwner }));
vi.mock('$lib/server/media/picker', () => import('../../src/lib/server/media/picker'));

import { load } from '../../src/routes/workspace/content/[id]/edit/+page.server';

const database = { query: vi.fn() };
const editorRead = vi.fn();
const editorHistory = vi.fn();

type LoadResult = Exclude<Awaited<ReturnType<typeof load>>, void>;

function loadPage(receipt?: string): Promise<LoadResult> {
  return load({
    params: { id: 'content-id' },
    cookies: { get: () => receipt, delete: vi.fn() },
    locals: { owner: { userId: 'owner', sessionId: 'session', reauthenticatedAt: new Date() } }
  } as unknown as Parameters<typeof load>[0]) as Promise<LoadResult>;
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.requireOwner.mockReturnValue({ userId: 'owner', sessionId: 'session', reauthenticatedAt: new Date() });
  dependencies.EditorService.mockImplementation(function () {
    return { read: editorRead, history: editorHistory };
  });
  editorRead.mockResolvedValue({
    payload: { title: '标题', cover: 'cover-id' },
    revision: 2,
    updatedAt: '2026-10-13T00:00:00.000Z'
  });
  editorHistory.mockResolvedValue({ items: [{ id: 'version-id', revision: 1 }], hasMore: false, nextCursor: null });
  database.query
    .mockResolvedValueOnce({ rows: [{ id: 'tag-id', name: '标签' }] })
    .mockResolvedValueOnce({ rows: [{ name: '系列' }] })
    .mockResolvedValueOnce({
      rows: [
        {
          key: 'cover-id',
          name: 'cover.webp',
          mime: 'image/webp',
          bytes: 1234,
          public_at: null,
          is_cover: false,
          is_content: true
        }
      ]
    });
});

describe('workspace editor load error boundary', () => {
  it('maps a missing content error to HTTP 404', async () => {
    editorRead.mockRejectedValueOnce(new Error('内容不存在'));

    await expect(loadPage()).rejects.toMatchObject({ status: 404, body: { message: '内容不存在' } });
  });

  it('propagates a database error from editor.read', async () => {
    const failure = new Error('database unavailable');
    editorRead.mockRejectedValueOnce(failure);

    await expect(loadPage()).rejects.toBe(failure);
  });

  it.each(['history', 'tags', 'series', 'media'])('propagates a database error from %s', async (stage) => {
    const failure = new Error(`${stage} query failed`);
    if (stage === 'history') editorHistory.mockRejectedValueOnce(failure);
    else {
      database.query.mockReset();
      if (stage === 'series' || stage === 'media')
        database.query.mockResolvedValueOnce({ rows: [{ id: 'tag-id', name: '标签' }] });
      if (stage === 'media') database.query.mockResolvedValueOnce({ rows: [{ name: '系列' }] });
      database.query.mockRejectedValueOnce(failure);
    }

    await expect(loadPage()).rejects.toBe(failure);
  });

  it('does not interpret later query failures as missing content', async () => {
    const failure = new Error('内容不存在');
    editorHistory.mockRejectedValueOnce(failure);

    await expect(loadPage()).rejects.toBe(failure);
  });

  it('exposes imported review warnings only to the matching draft and ignores malformed receipts', async () => {
    const result = await loadPage(
      JSON.stringify({ id: 'content-id', warnings: ['请核对站内媒体', '元数据保留在正文中'] })
    );
    expect(result.importWarnings).toEqual(['请核对站内媒体', '元数据保留在正文中']);
  });

  it.each(['not-json', JSON.stringify({ id: 'other-content', warnings: ['其他稿件提示'] })])(
    'does not attach malformed or unrelated import warnings: %s',
    async (receipt) => {
      expect((await loadPage(receipt)).importWarnings).toEqual([]);
    }
  );

  it('returns the editor data and related metadata for a valid content id', async () => {
    await expect(loadPage()).resolves.toEqual({
      id: 'content-id',
      payload: { title: '标题', cover: 'cover-id' },
      revision: 2,
      updatedAt: '2026-10-13T00:00:00.000Z',
      history: { items: [{ id: 'version-id', revision: 1 }], hasMore: false, nextCursor: null },
      importWarnings: [],
      tags: [{ id: 'tag-id', name: '标签' }],
      series: '系列（系列）',
      media: [
        {
          key: 'cover-id',
          name: 'cover.webp',
          mime: 'image/webp',
          bytes: 1234,
          public_at: null,
          is_cover: false,
          is_content: true
        }
      ],
      mediaHasMore: false,
      mediaNextOffset: 1,
      currentCover: {
        key: 'cover-id',
        name: 'cover.webp',
        mime: 'image/webp',
        bytes: 1234,
        public_at: null,
        is_cover: false,
        is_content: true
      }
    });
    expect(editorRead).toHaveBeenCalledWith('content-id');
    expect(editorHistory).toHaveBeenCalledWith('content-id');
    expect(database.query).toHaveBeenNthCalledWith(
      1,
      'SELECT id,name FROM tags WHERE deleted_at IS NULL ORDER BY name'
    );
    expect(database.query).toHaveBeenNthCalledWith(
      2,
      'SELECT s.name,s.kind FROM series s JOIN series_members m ON m.series_id=s.id WHERE m.content_id=$1',
      ['content-id']
    );
    expect(database.query).toHaveBeenNthCalledWith(3, expect.stringContaining('FROM media m JOIN media_variants v'), [
      'content-id',
      'cover-id',
      '',
      'all',
      'all',
      [],
      'recent',
      61,
      0
    ]);
    expect(database.query).toHaveBeenNthCalledWith(3, expect.stringContaining("m.mime LIKE 'image/%'"), [
      'content-id',
      'cover-id',
      '',
      'all',
      'all',
      [],
      'recent',
      61,
      0
    ]);
  });
});
