import { expect, it, vi, afterEach } from 'vitest';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { ContentStore } from '../../src/lib/server/content/store.js';
import { ClippingFsStore } from '../../src/lib/server/clippings/fs-store.js';
import { getWorkspaceOverview } from '../../src/lib/server/workspace/overview.js';
import { writeStatus } from '../../src/lib/server/backup/status.js';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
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
  const input = { SESSION_SECRET: 'a'.repeat(32) };
  expect(parseRuntimeConfig(input).contentRoot).toBe('./site-content');
  expect(parseRuntimeConfig({ ...input, CONTENT_ROOT: '/data/content/current' }).contentRoot).toBe(
    '/data/content/current'
  );
});
it('combines immutable content statistics, private clipping counts and file status streams', async () => {
  const root = await fixture(),
    statusRoot = resolve(root, 'status');
  vi.stubEnv('BACKUP_STATUS_ROOT', statusRoot);
  vi.stubEnv(
    'PUBLIC_SERVICES_JSON',
    JSON.stringify([
      { name: 'Termix', description: '服务入口、运行状态和备份统一在 Termix 管理。', url: 'http://100.64.0.10:8080/' }
    ])
  );
  const now = new Date('2026-12-12T00:00:00Z');
  await writeStatus(statusRoot, 'content-sync', {
    state: 'success',
    eventAt: now.toISOString(),
    collectedAt: now.toISOString(),
    detail: '切换通过'
  });
  const overview = await getWorkspaceOverview(now, new ContentStore(root), new ClippingFsStore(root));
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
  expect(overview.services[0]).toMatchObject({ name: 'Termix', url: 'http://100.64.0.10:8080/' });
});

it('sanitizes absolute server filesystem paths out of workspace content warnings', async () => {
  const root = await fixture();
  await writeFile(resolve(root, 'articles/broken.md'), '---\ndraft: "bad"\n---\n# 损坏');
  await writeFile(resolve(root, 'clippings/bad-clip.md'), '---\narchived: "bad"\n---\n# 坏收藏');
  const overview = await getWorkspaceOverview(
    new Date('2026-12-12T00:00:00Z'),
    new ContentStore(root),
    new ClippingFsStore(root)
  );
  expect(overview.contentWarnings.length).toBeGreaterThanOrEqual(2);
  for (const warning of overview.contentWarnings) {
    expect(warning.path).not.toContain(root);
    expect(warning.path.startsWith('/')).toBe(false);
    expect(warning.path).not.toContain('..');
  }
  expect(overview.contentWarnings.map((w) => w.path)).toEqual(
    expect.arrayContaining(['articles/broken.md', 'clippings/bad-clip.md'])
  );
});
