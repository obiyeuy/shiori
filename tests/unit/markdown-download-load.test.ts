import type { Pool } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({ getDb: vi.fn(), requireOwner: vi.fn() }));
vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/auth/require-owner', () => ({ requireOwner: dependencies.requireOwner }));
vi.mock('$lib/server/content/editor', () => import('../../src/lib/server/content/editor'));

import { EditorService } from '../../src/lib/server/content/editor';
import { GET } from '../../src/routes/workspace/import-export/download/+server';

const database = {} as Pool;
const exportMarkdown = vi.spyOn(EditorService.prototype, 'exportMarkdown');

function request() {
  const event = {
    url: new URL('http://localhost/workspace/import-export/download?id=content-id&version=draft'),
    locals: { owner: { id: 'owner-id' } }
  };
  return event as unknown as Parameters<typeof GET>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.requireOwner.mockReturnValue({ id: 'owner-id' });
});

describe('Markdown download route', () => {
  it('maps a missing version error to 404 after requiring an owner', async () => {
    exportMarkdown.mockRejectedValueOnce(new Error('版本不存在'));

    await expect(GET(request())).rejects.toMatchObject({ status: 404, body: { message: '版本不存在' } });
    expect(dependencies.requireOwner).toHaveBeenCalledTimes(1);
  });

  it.each([new Error('数据库连接失败'), new Error('意外导出失败')])(
    'lets internal errors bubble unchanged: %s',
    async (failure) => {
      exportMarkdown.mockRejectedValueOnce(failure);

      await expect(GET(request())).rejects.toBe(failure);
    }
  );

  it('returns Markdown as an attachment with the exported body', async () => {
    exportMarkdown.mockResolvedValueOnce('# 导出正文');

    const response = await GET(request());

    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="content.md"');
    await expect(response.text()).resolves.toBe('# 导出正文');
  });

  it('requires the owner before opening the database or exporting', async () => {
    const order: string[] = [];
    dependencies.requireOwner.mockImplementation(() => {
      order.push('owner');
    });
    dependencies.getDb.mockImplementation(() => {
      order.push('db');
      return database;
    });
    exportMarkdown.mockImplementationOnce(async () => {
      order.push('export');
      return 'body';
    });

    await GET(request());

    expect(order).toEqual(['owner', 'db', 'export']);
  });
});
