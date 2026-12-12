import { expect, it, vi, afterEach } from 'vitest';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { ContentStore } from '../../src/lib/server/content/store.js';
import { ClippingFsStore } from '../../src/lib/server/clippings/fs-store.js';
import { WorkspaceService } from '../../src/lib/server/workspace/service.js';
import { getWorkspaceOverview } from '../../src/lib/server/workspace/overview.js';
import { writeStatus } from '../../src/lib/server/backup/status.js';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
const owner = { userId: 'user-id', sessionId: 'session-id', reauthenticatedAt: new Date() };
async function fixture() {
  const base = resolve('.local/verification');
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(resolve(base, 'content-workspace-'));
  await mkdir(resolve(root, 'articles'));
  await writeFile(resolve(root, 'articles/live.md'), '# 已公开');
  await mkdir(resolve(root, 'notes'));
  await writeFile(resolve(root, 'notes/draft.md'), '---\ndraft: true\n---\n# 草稿');
  await mkdir(resolve(root, 'clippings'));
  await writeFile(resolve(root, 'clippings/saved.md'), '# 收藏');
  return root;
}
afterEach(() => vi.unstubAllEnvs());
it('configures CONTENT_ROOT independently of filesystem reads', () => {
  const input = { DATABASE_URL: 'postgres://localhost/site', SESSION_SECRET: 'a'.repeat(32) };
  expect(parseRuntimeConfig(input).contentRoot).toBe('./site-content');
  expect(parseRuntimeConfig({ ...input, CONTENT_ROOT: '/data/content/current' }).contentRoot).toBe(
    '/data/content/current'
  );
});
it('saves settings using file keys and retained tables, without a banner', async () => {
  const root = await fixture();
  vi.stubEnv('CONTENT_ROOT', root);
  const query = vi.fn(async () => ({ rows: [{ id: 'session-id' }], rowCount: 1 })),
    release = vi.fn();
  const pool = { connect: async () => ({ query, release }) } as unknown as Pool;
  const service = new WorkspaceService(pool);
  await service.saveSettings(owner, {
    siteName: '站点',
    intro: '',
    featured: ['article/live'],
    projects: [],
    giscus: { enabled: false }
  });
  expect(query.mock.calls).not.toHaveLength(0);
  expect(release).toHaveBeenCalledOnce();
  const statements = query.mock.calls as unknown as [string, unknown[]][];
  expect(statements.map(([sql]) => sql).join(' ')).not.toMatch(/media_variants|content_items/);
  expect(statements.find(([, params]) => params?.[0] === 'featured-content')?.[1][1]).toBe('["article/live"]');
  await expect(
    service.saveSettings(owner, {
      siteName: '站点',
      intro: '',
      featured: ['note/draft'],
      projects: [],
      giscus: { enabled: false }
    })
  ).rejects.toThrow(/公开内容/);
});
it('combines immutable content statistics, private clipping counts and file status streams', async () => {
  const root = await fixture(),
    statusRoot = resolve(root, 'status');
  vi.stubEnv('BACKUP_STATUS_ROOT', statusRoot);
  const now = new Date('2026-12-12T00:00:00Z');
  await writeStatus(statusRoot, 'content-sync', {
    state: 'success',
    eventAt: now.toISOString(),
    collectedAt: now.toISOString(),
    detail: '切换通过'
  });
  const query = vi.fn(async () => ({ rows: [{ id: 'service-id', name: '服务' }] }));
  const overview = await getWorkspaceOverview(
    { query } as unknown as Pool,
    now,
    new ContentStore(root),
    new ClippingFsStore(root)
  );
  expect(overview.counts).toMatchObject({
    published: 1,
    drafts: 1,
    total: 2,
    clippings: 1,
    byType: { article: { published: 1, drafts: 0, total: 1 } }
  });
  expect(overview.contentSync.state).toBe('success');
  expect(overview.contentWarnings).toEqual([]);
  expect(overview.contentLoadedAt).toBeTruthy();
  expect(query).toHaveBeenCalledOnce();
  expect(query.mock.calls[0]).toEqual(['SELECT * FROM service_links ORDER BY name LIMIT 5']);
});
