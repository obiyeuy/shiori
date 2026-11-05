import { it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { getCurrentPublicBySlug } from '../helpers/content-fixture.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
const pool = await testDatabase();
afterAll(() => pool.end());
const repo = new ContentRepository(pool);
const service = new PublicationService(pool);
async function draft(slug: string) {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: 'Title', body: 'body', slug }, 0);
  return id;
}
it('publishes once by idempotency key, keeps RSS identity and rejects changed confirmation', async () => {
  const id = await draft('one');
  const options = { key: randomUUID(), revision: 1, expectedScheduleRevision: null };
  const [a, b] = await Promise.all([service.publishNow(id, options), service.publishNow(id, options)]);
  expect(a.versionId).toBe(b.versionId);
  expect((await pool.query('SELECT * FROM publication_events WHERE content_id=$1', [id])).rowCount).toBe(1);
  await repo.saveDraft(id, { body: 'new', slug: 'two' }, 1);
  await expect(service.publishNow(id, { ...options, key: randomUUID() })).rejects.toThrow(/修订/);
  const second = await service.publishNow(id, { ...options, key: randomUUID(), revision: 2, important: true });
  expect(second.rssId).toBe(a.rssId);
  expect((await getCurrentPublicBySlug(pool, 'article', 'one'))?.slug).toBe('two');
  expect(
    (await pool.query("SELECT * FROM publication_events WHERE content_id=$1 AND kind='important'", [id])).rowCount
  ).toBe(1);
});
it('preflight blocks missing references and rollback preserves the old public version', async () => {
  const id = await draft('safe');
  const first = await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(id, { body: '![missing](media:01234567-89ab-4def-8123-456789abcdef)' }, 1);
  expect((await service.runPreflight(id, 2)).ok).toBe(false);
  await expect(
    service.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: null })
  ).rejects.toThrow();
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBe(first.versionId);
});
it('explicit schedule preservation and withdrawal are atomic with worker races', async () => {
  const id = await draft('race');
  const schedule = await service.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 60_000)
  });
  await repo.saveDraft(id, { body: 'manual new' }, 1);
  await service.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: 1, keepSchedule: true });
  expect((await pool.query('SELECT status FROM schedules WHERE id=$1', [schedule.id])).rows[0].status).toBe('pending');
  const current = (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0]
    .public_version_id;
  const [, withdrawal] = await Promise.allSettled([
    service.scanDueSchedules(new Date(Date.now() + 120_000)),
    service.withdrawPublication(id, {
      key: randomUUID(),
      expectedPublicVersionId: current,
      expectedScheduleRevision: 1
    })
  ]);
  const pointer = (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0]
    .public_version_id;
  if (withdrawal.status === 'fulfilled') {
    expect(pointer).toBeNull();
    await service.scanDueSchedules(new Date(Date.now() + 240_000));
    expect((await pool.query('SELECT * FROM public_content WHERE content_id=$1', [id])).rowCount).toBe(0);
  } else {
    expect(withdrawal.reason.message).toMatch(/公开版本|排期状态/);
    expect(pointer).not.toBeNull();
    expect((await pool.query('SELECT status FROM schedules WHERE id=$1', [schedule.id])).rows[0].status).toBe(
      'completed'
    );
  }
});
it('rejects a stale withdrawal confirmation after a newer publication', async () => {
  const id = await draft('withdraw-version');
  const first = await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(id, { body: 'newer' }, 1);
  const second = await service.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: null });
  await expect(
    service.withdrawPublication(id, {
      key: randomUUID(),
      expectedPublicVersionId: first.versionId,
      expectedScheduleRevision: null
    })
  ).rejects.toThrow(/公开版本/);
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBe(second.versionId);
});
it('cannot cancel a replacement schedule using confirmation from an older schedule', async () => {
  const id = await draft('schedule-replacement');
  const first = await service.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 60_000)
  });
  await service.updateSchedule(first.id, first.revision, 'cancel');
  await service.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 120_000)
  });
  await expect(
    service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: first.revision })
  ).rejects.toThrow(/排期状态/);
});
it('replays a withdrawal without withdrawing a later publication and rejects newer schedule state', async () => {
  const id = await draft('withdraw-replay');
  const first = await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  const options = { key: randomUUID(), expectedPublicVersionId: first.versionId, expectedScheduleRevision: null };
  expect(await service.withdrawPublication(id, options)).toEqual({ withdrawn: true });
  const newer = await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  expect(await service.withdrawPublication(id, options)).toEqual({ withdrawn: true });
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBe(newer.versionId);
  const scheduled = await service.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 60_000)
  });
  await expect(
    service.withdrawPublication(id, {
      key: randomUUID(),
      expectedPublicVersionId: newer.versionId,
      expectedScheduleRevision: null
    })
  ).rejects.toThrow(/排期状态/);
  expect((await pool.query('SELECT status FROM schedules WHERE id=$1', [scheduled.id])).rows[0].status).toBe('pending');
});
