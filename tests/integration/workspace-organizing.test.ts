import { it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner, authenticatePassword, resolveSession } from '../../src/lib/server/auth/service.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
import { WorkspaceService } from '../../src/lib/server/workspace/service.js';
const db = await testDatabase();
afterAll(() => db.end());
await initializeOwner(db, { password: 'organizing-test-password' });
const owner = (await resolveSession(db, (await authenticatePassword(db, 'organizing-test-password')).token))!;
const service = new WorkspaceService(db),
  repo = new ContentRepository(db);
it('allows independent membership and ordering in multiple series', async () => {
  const a = await repo.createContent('article'),
    b = await repo.createContent('note');
  const input = { description: '', status: 'draft', archived: false };
  const first = await service.saveSeries(owner, { ...input, name: '第一', members: [a, b] });
  const second = await service.saveSeries(owner, { ...input, name: '第二', members: [b, a] });
  await service.saveSeries(owner, { ...input, id: first, name: '第一', members: [b] });
  expect(
    (await db.query('SELECT content_id FROM series_members WHERE series_id=$1 ORDER BY position', [second])).rows.map(
      (r) => r.content_id
    )
  ).toEqual([b, a]);
  expect((await db.query('SELECT id FROM content_items WHERE id=$1', [a])).rowCount).toBe(1);
});
it('deletes an active tag without losing historical snapshots or content', async () => {
  const tag = await service.saveTag(owner, { name: '旧分类' }),
    id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '测试', slug: 'tag-history', body: '正文', tags: [tag] }, 0);
  await new PublicationService(db).publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await service.deleteTag(owner, tag);
  expect((await db.query('SELECT name_snapshot FROM version_tags WHERE tag_id=$1', [tag])).rows[0].name_snapshot).toBe(
    '旧分类'
  );
  expect((await db.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload.tags).toEqual([]);
  expect(
    (await db.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBeTruthy();
  expect(await service.saveTag(owner, { name: '旧分类' })).not.toBe(tag);
});
it('keeps collections separate and does not expose draft members or select an arbitrary reading series', async () => {
  const { publicCollection, publicSeries, publicDetailNavigation } =
    await import('../../src/lib/server/public-queries.js');
  const visible = await repo.createContent('article'),
    hidden = await repo.createContent('note');
  await repo.saveDraft(visible, { title: '公开章节', slug: 'group-context', body: '公开正文' }, 0);
  await new PublicationService(db).publishNow(visible, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null
  });
  const shared = {
    name: '同名组织',
    description: '简介',
    status: 'public',
    archived: false,
    members: [hidden, visible]
  };
  const collection = await service.saveSeries(owner, { ...shared, kind: 'collection', sortOrder: 'newest' });
  const series = await service.saveSeries(owner, { ...shared, kind: 'series' });
  expect((await publicSeries(db)).map((g) => g.id)).not.toContain(collection);
  expect((await publicCollection(db, 'collection', collection))?.items.map((i) => i.content_id)).toEqual([visible]);
  expect(await publicCollection(db, 'series', collection)).toBeNull();
  expect((await publicDetailNavigation(db, visible, 'article')).series).toBeNull();
  expect((await publicDetailNavigation(db, visible, 'article', series)).series?.total).toBe(1);
  expect((await publicDetailNavigation(db, visible, 'article', collection)).series).toBeNull();
});
it('does not revive deleted tags when restoring a historical version', async () => {
  const { EditorService } = await import('../../src/lib/server/content/editor.js');
  const tag = await service.saveTag(owner, { name: '恢复测试' }),
    id = await repo.createContent('note');
  await repo.saveDraft(id, { title: '历史', tags: [tag] }, 0);
  const editor = new EditorService(db);
  const version = await editor.snapshot(id, 1, 'manual');
  await service.deleteTag(owner, tag);
  await editor.restoreVersion(id, version, 2);
  expect((await editor.read(id)).payload.tags).toEqual([]);
  await repo.saveDraft(id, { tags: [tag] }, 3);
  expect((await editor.read(id)).payload.tags).toEqual([]);
});
