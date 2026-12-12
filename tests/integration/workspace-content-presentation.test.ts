import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { testDatabase } from '../helpers/database.js';
import { fileContentFixture } from '../helpers/file-content.js';
import { getWorkspaceOverview } from '../../src/lib/server/workspace/overview.js';
import { resolve } from 'node:path';

const db = await testDatabase();
afterAll(() => db.end());
let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeEach(async () => {
  fixture = await fileContentFixture();
});

it('summarizes file content types, hidden drafts and private clippings in the current workspace overview', async () => {
  await fixture.document('articles/live.md', { title: '工作流入门', summary: '介绍' }, '完整正文');
  await fixture.document('notes/draft.md', { title: '未发布笔记', draft: true }, '私密正文');
  await fixture.document('moments/future.md', { date: '2099-01-01' }, '未来动态');
  await fixture.document('clippings/saved.md', { title: '私密收藏' });
  vi.stubEnv('BACKUP_STATUS_ROOT', resolve(fixture.root, 'status'));
  try {
    const overview = await getWorkspaceOverview(db, new Date(), fixture.store, fixture.clippings);
    expect(overview.counts).toMatchObject({
      published: 1,
      drafts: 2,
      total: 3,
      clippings: 1,
      byType: {
        article: { published: 1, drafts: 0, total: 1 },
        note: { published: 0, drafts: 1, total: 1 },
        moment: { published: 0, drafts: 1, total: 1 }
      }
    });
    expect(overview.contentWarnings).toEqual([]);
    expect(overview).not.toHaveProperty('contents');
    expect(JSON.stringify(overview)).not.toContain('私密正文');
    await fixture.document('notes/draft.md', { title: '已发布笔记' });
    await fixture.store.forceReload();
    expect((await getWorkspaceOverview(db, new Date(), fixture.store, fixture.clippings)).counts).toMatchObject({
      published: 2,
      drafts: 1,
      total: 3
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
