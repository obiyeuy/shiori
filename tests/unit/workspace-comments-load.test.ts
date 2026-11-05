import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({ getDb: vi.fn(), requireOwner: vi.fn(), publicGiscusConfig: vi.fn() }));

vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/auth/require-owner', () => ({ requireOwner: dependencies.requireOwner }));
vi.mock('$lib/server/giscus', () => ({ publicGiscusConfig: dependencies.publicGiscusConfig }));

import { load } from '../../src/routes/workspace/comments/+page.server';

const database = { query: vi.fn() };

function loadPage() {
  return load({
    locals: { owner: { userId: 'owner', sessionId: 'session' } },
    url: new URL('https://site.example/workspace/comments')
  } as unknown as Parameters<typeof load>[0]);
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.requireOwner.mockReturnValue({ userId: 'owner', sessionId: 'session' });
  dependencies.publicGiscusConfig.mockResolvedValue(null);
});

describe('workspace comments route load', () => {
  it('excludes archived content from the comment settings list', async () => {
    const visible = { id: 'visible', title: '可见文章', enabled: true };
    database.query.mockResolvedValueOnce({ rows: [visible] });

    await expect(loadPage()).resolves.toEqual({ config: null, items: [visible] });

    const [itemsQuery] = database.query.mock.calls;
    expect(itemsQuery[0]).toContain("WHERE c.type IN ('article','note','project') AND NOT c.archived");
    expect(itemsQuery[0]).toContain('ORDER BY d.updated_at DESC NULLS LAST LIMIT 20');
  });

  it('keeps owner authentication before reading comment settings', async () => {
    const order: string[] = [];
    dependencies.requireOwner.mockImplementation(() => {
      order.push('owner');
    });
    dependencies.getDb.mockImplementation(() => {
      order.push('db');
      return database;
    });
    dependencies.publicGiscusConfig.mockImplementation(async () => {
      order.push('config');
      return null;
    });
    database.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });

    await loadPage();

    expect(order).toEqual(['owner', 'db', 'config', 'db']);
  });
});
