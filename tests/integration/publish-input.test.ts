import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { getTestDatabaseUrl } from '../../scripts/integration-database.mjs';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';

const state = vi.hoisted(() => ({ pool: null as Pool | null }));
vi.mock('$lib/server/db/client', () => ({ getDb: () => state.pool }));
vi.mock('$lib/server/publish/service', () => import('../../src/lib/server/publish/service.js'));
vi.mock('$lib/server/publish/input', () => import('../../src/lib/server/publish/input.js'));
vi.mock('$lib/server/config', () => import('../../src/lib/server/config.js'));
vi.mock('$lib/server/auth/require-owner', () => import('../../src/lib/server/auth/require-owner.js'));
import { POST, GET } from '../../src/routes/workspace/content/[id]/publish/api/+server.js';
import { handle } from '../../src/hooks.server.js';

const pool = await testDatabase();
state.pool = pool;
const root = await mkdtemp(join(tmpdir(), 'publish-input-'));
vi.stubEnv('MEDIA_ROOT', root);
vi.stubEnv('SESSION_SECRET', 'publish-input-test-secret-at-least-32-characters');
afterAll(async () => {
  vi.unstubAllEnvs();
  await pool.end();
});
const repo = new ContentRepository(pool),
  service = new PublicationService(pool, root);
type Event = Parameters<typeof POST>[0];
function event(id: string, input: unknown, raw?: string): Event {
  const url = new URL(`http://publish.test/workspace/content/${id}/publish/api`);
  return {
    params: { id },
    url,
    locals: { owner: { userId: randomUUID(), sessionId: randomUUID(), reauthenticatedAt: new Date() } },
    request: new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: url.origin },
      body: raw ?? JSON.stringify(input)
    })
  } as unknown as Event;
}
async function fixture(published = true, scheduled = false) {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '发布输入测试', slug: `input-${id}`, body: '旧公开正文' }, 0);
  const old = published
    ? await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null })
    : null;
  const schedule = scheduled
    ? await service.createSchedule(id, {
        key: randomUUID(),
        revision: 1,
        expectedScheduleRevision: null,
        runAt: new Date(Date.now() + 3_600_000)
      })
    : null;
  const media = randomUUID();
  await pool.query("INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'draft.png','image/png',7,'ready')", [
    media
  ]);
  await pool.query(
    "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes,provider,remote_key,remote_url,remote_album_id) VALUES($1,'display',NULL,'image/png',7,'lsky',$2,'https://images.test/i/a.png',2)",
    [media, media + '.png']
  );
  await repo.saveDraft(id, { body: `![新稿媒体](media:${media})` }, 1);
  return { id, media, old, schedule };
}
async function contents(id: string, media: string) {
  const rows: Record<string, unknown> = {
    content: (await pool.query('SELECT * FROM content_items WHERE id=$1', [id])).rows
  };
  for (const table of [
    'drafts',
    'versions',
    'media_references',
    'public_content',
    'schedules',
    'publication_operations',
    'publication_events',
    'url_aliases'
  ]) {
    rows[table] = (await pool.query(`SELECT * FROM ${table} WHERE content_id=$1`, [id])).rows;
  }
  rows.media = (await pool.query('SELECT * FROM media WHERE key=$1', [media])).rows;
  rows.variants = (await pool.query('SELECT * FROM media_variants WHERE media_key=$1', [media])).rows;
  return rows;
}
async function rejected(input: unknown, raw?: string, published = true) {
  const { id, media } = await fixture(published),
    before = await contents(id, media);
  const response = await POST(event(id, input, raw));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: '发布请求格式无效' });
  expect(await contents(id, media)).toEqual(before);
}
it('rejects a null JSON root with a definite safe input error', () => rejected(null));
it('rejects malformed JSON without returning decoder details or an unknown-result status', () =>
  rejected(undefined, '{'));
it('rejects malformed booleans instead of publishing and exposing the draft media', () =>
  rejected({
    action: 'publish',
    key: randomUUID(),
    revision: 2,
    expectedScheduleRevision: null,
    important: 'true',
    keepSchedule: false,
    runAt: null
  }));
it('requires explicit withdrawal confirmations even when both current states are null', () =>
  rejected({ action: 'withdraw', key: randomUUID() }, undefined, false));
it('rejects malformed schedule-preservation flags without cancelling a frozen active schedule', async () => {
  const { id, media } = await fixture(true, true),
    before = await contents(id, media);
  const response = await POST(
    event(id, {
      action: 'publish',
      key: randomUUID(),
      revision: 2,
      expectedScheduleRevision: 1,
      important: false,
      keepSchedule: 'true',
      runAt: null
    })
  );
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: '发布请求格式无效' });
  expect(await contents(id, media)).toEqual(before);
});
it('rejects a non-UUID operation-result key before querying PostgreSQL', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  const e = event(id, null);
  e.url.searchParams.set('key', '-'.repeat(36));
  const response = await GET(e);
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: '发布请求格式无效' });
  expect(await contents(id, media)).toEqual(before);
});

const key = '01234567-89ab-4def-8123-456789abcdef';
const publishRequest = {
  action: 'publish',
  key,
  revision: 2,
  expectedScheduleRevision: null,
  important: false,
  keepSchedule: false,
  runAt: null
};
const scheduleRequest = { ...publishRequest, action: 'schedule', runAt: '2099-10-11T04:00:00.000Z' };
const withdrawRequest = { action: 'withdraw', key, expectedPublicVersionId: key, expectedScheduleRevision: null };
const invalid: unknown[] = [
  [],
  'text',
  42,
  true,
  {},
  { action: 'unknown' },
  { action: [] },
  ...[
    undefined,
    null,
    false,
    1,
    '',
    '-'.repeat(36),
    key.toUpperCase(),
    '0123456789ab-4def-8123-456789abcdef---'
  ].flatMap((key) => [
    { ...publishRequest, key },
    { ...scheduleRequest, key },
    { ...withdrawRequest, key }
  ]),
  ...[undefined, null, false, '2', -1, 1.5, Number.MAX_SAFE_INTEGER + 1].flatMap((revision) => [
    { ...publishRequest, revision },
    { ...scheduleRequest, revision }
  ]),
  ...[undefined, false, '1', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1].flatMap((expectedScheduleRevision) => [
    { ...publishRequest, expectedScheduleRevision },
    { ...scheduleRequest, expectedScheduleRevision },
    { ...withdrawRequest, expectedScheduleRevision }
  ]),
  ...[null, 0, 'false', [], {}].flatMap((flag) => [
    { ...publishRequest, important: flag },
    { ...publishRequest, keepSchedule: flag },
    { ...scheduleRequest, important: flag },
    { ...scheduleRequest, keepSchedule: flag }
  ]),
  ...[
    undefined,
    null,
    0,
    false,
    [],
    {},
    '',
    'invalid',
    '2099-02-30T04:00:00Z',
    '2099-10-11',
    '2099-10-11T04:00:00',
    '2099-10-11T25:00:00Z',
    '2099-10-11T04:00:00+25:00'
  ].map((runAt) => ({ ...scheduleRequest, runAt })),
  ...[false, 0, 'invalid', '2099-02-30T04:00:00Z'].map((runAt) => ({ ...publishRequest, runAt })),
  ...[undefined, false, 0, '', key.toUpperCase(), '-'.repeat(36)].map((expectedPublicVersionId) => ({
    ...withdrawRequest,
    expectedPublicVersionId
  })),
  { ...publishRequest, unexpected: true },
  { ...scheduleRequest, unexpected: true },
  { ...withdrawRequest, important: false }
];
it.each(invalid.map((input, index) => ({ input, index })))(
  'rejects invalid publication request $index without changing stored state',
  ({ input }) => rejected(input)
);
it.each([undefined, '', key.toUpperCase(), 'invalid', '-'.repeat(36)])(
  'rejects missing or invalid GET keys (%s)',
  async (key) => {
    const { id, media } = await fixture(),
      before = await contents(id, media);
    const e = event(id, null);
    if (key !== undefined) e.url.searchParams.set('key', key);
    const response = await GET(e);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: '发布请求格式无效' });
    expect(await contents(id, media)).toEqual(before);
  }
);
it('guards invalid direct-call publish and schedule options without silently coercing flags or confirmations', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  const options = { key: randomUUID(), revision: 2, expectedScheduleRevision: null };
  const bad = [
    null,
    [],
    new Date(),
    Object.create({ key }),
    { ...options, key: '-'.repeat(36) },
    { ...options, revision: NaN },
    { ...options, revision: Infinity },
    { ...options, revision: 0.5 },
    { ...options, expectedScheduleRevision: undefined },
    { ...options, important: 'true' },
    { ...options, keepSchedule: 1 }
  ];
  for (const input of bad) {
    await expect(service.publishNow(id, input as Parameters<typeof service.publishNow>[1])).rejects.toThrow(
      '发布请求格式无效'
    );
    await expect(service.createSchedule(id, input as Parameters<typeof service.createSchedule>[1])).rejects.toThrow(
      '发布请求格式无效'
    );
    expect(await contents(id, media)).toEqual(before);
  }
  for (const runAt of [undefined, null, '2099-10-11T04:00:00Z', new Date(NaN)]) {
    await expect(
      service.createSchedule(id, { ...options, runAt } as Parameters<typeof service.createSchedule>[1])
    ).rejects.toThrow('发布请求格式无效');
    expect(await contents(id, media)).toEqual(before);
  }
});
it('requires explicit direct withdrawal confirmation and guards direct result lookup keys', async () => {
  const { id, media } = await fixture(false),
    before = await contents(id, media);
  for (const options of [
    { key: randomUUID() },
    { key: randomUUID(), expectedPublicVersionId: null },
    { key: randomUUID(), expectedScheduleRevision: null },
    { key: randomUUID(), expectedPublicVersionId: false, expectedScheduleRevision: null },
    { key: randomUUID(), expectedPublicVersionId: null, expectedScheduleRevision: 0 }
  ]) {
    await expect(
      service.withdrawPublication(id, options as Parameters<typeof service.withdrawPublication>[1])
    ).rejects.toThrow('发布请求格式无效');
    expect(await contents(id, media)).toEqual(before);
  }
  await expect(service.operationResult(id, '-'.repeat(36))).rejects.toThrow('发布请求格式无效');
  expect(await contents(id, media)).toEqual(before);
});

it('publishes the real page shape, exposes only its display media, and replays without new versions', async () => {
  const { id, media } = await fixture();
  const options = { ...publishRequest, key: randomUUID(), important: true, runAt: '2099-10-11T12:00:00+08:00' };
  const response = await POST(event(id, options));
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({ versionId: expect.any(String), schedule: 'none', url: `/articles/input-${id}` });
  expect(
    (await pool.query('SELECT public_at FROM media_variants WHERE media_key=$1', [media])).rows[0].public_at
  ).not.toBeNull();
  expect((await pool.query('SELECT body_text FROM public_content WHERE content_id=$1', [id])).rows[0].body_text).toBe(
    '新稿媒体'
  );
  expect(
    (await pool.query('SELECT kind FROM publication_events WHERE content_id=$1 ORDER BY created_at DESC LIMIT 1', [id]))
      .rows[0].kind
  ).toBe('important');
  const before = await contents(id, media);
  const replay = await POST(event(id, { ...options, runAt: null }));
  expect(replay.status).toBe(200);
  expect(await replay.json()).toEqual(result);
  expect(await contents(id, media)).toEqual(before);
  const changed = await POST(event(id, { ...options, important: false }));
  expect(changed.status).toBe(422);
  expect(await changed.json()).toEqual({ error: '操作键已用于不同请求' });
  expect(await contents(id, media)).toEqual(before);
  const lookup = event(id, null);
  lookup.url.searchParams.set('key', options.key);
  const found = await GET(lookup);
  expect(found.status).toBe(200);
  expect(await found.json()).toEqual({ result });
  lookup.url.searchParams.set('key', randomUUID());
  expect(await (await GET(lookup)).json()).toEqual({ result: null });
  lookup.params.id = randomUUID();
  lookup.url.searchParams.set('key', options.key);
  expect(await (await GET(lookup)).json()).toEqual({ result: null });
});
it('creates a frozen schedule with page flags, keeps or cancels it by explicit manual publish confirmation', async () => {
  const { id, media } = await fixture();
  const options = { ...scheduleRequest, key: randomUUID(), important: true };
  const response = await POST(event(id, options));
  expect(response.status).toBe(200);
  const schedule = await response.json();
  expect(schedule).toEqual({ id: expect.any(String), revision: 1 });
  expect(
    (await pool.query('SELECT status,run_at,important FROM schedules WHERE id=$1', [schedule.id])).rows[0]
  ).toEqual({ status: 'pending', run_at: new Date('2099-10-11T04:00:00Z'), important: true });
  expect(
    (await pool.query('SELECT public_at FROM media_variants WHERE media_key=$1', [media])).rows[0].public_at
  ).toBeNull();
  const before = await contents(id, media);
  expect(await (await POST(event(id, options))).json()).toEqual(schedule);
  expect(await contents(id, media)).toEqual(before);
  const stale = await POST(event(id, { ...publishRequest, key: randomUUID() }));
  expect(stale.status).toBe(422);
  expect(await stale.json()).toEqual({ error: '排期状态已变化，请重新核对' });
  expect(await contents(id, media)).toEqual(before);
  const keep = await POST(
    event(id, { ...publishRequest, key: randomUUID(), expectedScheduleRevision: 1, keepSchedule: true })
  );
  expect(keep.status).toBe(200);
  expect(await keep.json()).toMatchObject({ schedule: 'kept' });
  const cancel = await POST(event(id, { ...publishRequest, key: randomUUID(), expectedScheduleRevision: 1 }));
  expect(cancel.status).toBe(200);
  expect(await cancel.json()).toMatchObject({ schedule: 'cancelled' });
  expect((await pool.query('SELECT status,revision FROM schedules WHERE id=$1', [schedule.id])).rows[0]).toEqual({
    status: 'cancelled',
    revision: 2
  });
});
it('withdraws with both confirmations, cancels its schedule, and never withdraws a newer publication on replay', async () => {
  const { id, media, old } = await fixture(true, true);
  const options = {
    action: 'withdraw',
    key: randomUUID(),
    expectedPublicVersionId: old!.versionId,
    expectedScheduleRevision: 1
  };
  const response = await POST(event(id, options));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ withdrawn: true });
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBeNull();
  expect((await pool.query('SELECT * FROM public_content WHERE content_id=$1', [id])).rowCount).toBe(0);
  expect((await pool.query('SELECT status,revision FROM schedules WHERE content_id=$1', [id])).rows[0]).toEqual({
    status: 'cancelled',
    revision: 2
  });
  const next = await service.publishNow(id, { key: randomUUID(), revision: 2, expectedScheduleRevision: null });
  const before = await contents(id, media);
  expect(await (await POST(event(id, options))).json()).toEqual({ withdrawn: true });
  expect(await contents(id, media)).toEqual(before);
  const stale = await POST(event(id, { ...options, key: randomUUID() }));
  expect(stale.status).toBe(422);
  expect(await stale.json()).toEqual({ error: '公开版本已变化，请重新核对' });
  expect(await contents(id, media)).toEqual(before);
  const confirmed = await POST(
    event(id, {
      ...options,
      key: randomUUID(),
      expectedPublicVersionId: next.versionId,
      expectedScheduleRevision: null
    })
  );
  expect(confirmed.status).toBe(200);
});
it('accepts explicit null withdrawal confirmations and retains omitted boolean defaults and direct-call fingerprints', async () => {
  const { id, media } = await fixture(false);
  const nullWithdrawal = await POST(
    event(id, { action: 'withdraw', key: randomUUID(), expectedPublicVersionId: null, expectedScheduleRevision: null })
  );
  expect(nullWithdrawal.status).toBe(200);
  const bare = { action: 'publish', key: randomUUID(), revision: 2, expectedScheduleRevision: null };
  const response = await POST(event(id, bare));
  expect(response.status).toBe(200);
  const result = await response.json();
  const before = await contents(id, media);
  expect(await (await POST(event(id, { ...bare, important: false, keepSchedule: false, runAt: null }))).json()).toEqual(
    result
  );
  expect(await contents(id, media)).toEqual(before);
  const direct = { key: randomUUID(), revision: 2, expectedScheduleRevision: null };
  const directResult = await service.publishNow(id, direct);
  expect(await service.publishNow(id, direct)).toEqual(directResult);
  await expect(service.publishNow(id, { ...direct, important: false, keepSchedule: false })).rejects.toThrow(
    '操作键已用于不同请求'
  );
});
it.each([
  {
    action: 'publish',
    hash: 'a95d62aa6cb28266a6220becc2ad8363da65448596193237f52653ca835d668c',
    request: { ...publishRequest, key: '01234567-89ab-4def-8123-456789abcde0' },
    result: {
      versionId: key,
      rssId: 'legacy',
      url: '/articles/legacy',
      publishedAt: '2020-10-11T04:00:00.000Z',
      schedule: 'none'
    }
  },
  {
    action: 'schedule',
    hash: '63e64ffef2ee44e11067c9e09135edfde4e3445f1aac0c194d879b839bf68737',
    request: { ...scheduleRequest, key: '01234567-89ab-4def-8123-456789abcde1', runAt: '2020-10-11T04:00:00.000Z' },
    result: { id: key, revision: 1 }
  },
  {
    action: 'withdraw',
    hash: 'f2ed1d14281420c6f49a877c89b06b7be3d9845ad2ba4ccd6fc52f4dc5bd4d1a',
    request: { ...withdrawRequest, key: '01234567-89ab-4def-8123-456789abcde2' },
    result: { withdrawn: true }
  }
])(
  'replays a stored pre-parser $action fingerprint without altering current state',
  async ({ hash, request, result }) => {
    const { id, media } = await fixture(true, true);
    // Literal hashes pin the old HTTP contract independently of the new parser.
    await pool.query('INSERT INTO publication_operations(key,content_id,fingerprint,result) VALUES($1,$2,$3,$4)', [
      request.key,
      id,
      hash,
      result
    ]);
    const before = await contents(id, media);
    const response = await POST(event(id, request));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(result);
    expect(await contents(id, media)).toEqual(before);
  }
);
it('preflights a missing revision-zero draft without publishing it or writing state', async () => {
  const id = await repo.createContent('article'),
    media = randomUUID();
  const before = await contents(id, media);
  const response = await POST(event(id, { ...publishRequest, key: randomUUID(), revision: 0 }));
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({ error: '修订已变化，请重新核对' });
  expect(await contents(id, media)).toEqual(before);
  const preflight = await service.runPreflight(id, 0);
  expect(preflight.ok).toBe(false);
  expect(preflight.errors.map((error) => error.field)).toEqual(expect.arrayContaining(['title', 'slug', 'body']));
  expect(await contents(id, media)).toEqual(before);
});
it('classifies stale revisions, past schedule times and failed preflight as definite business failures', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  for (const [input, error] of [
    [{ ...publishRequest, key: randomUUID(), revision: 1 }, '修订已变化，请重新核对'],
    [{ ...scheduleRequest, key: randomUUID(), runAt: '2020-10-11T04:00:00.000Z' }, '排期必须晚于当前时间']
  ] as const) {
    const response = await POST(event(id, input));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error });
    expect(await contents(id, media)).toEqual(before);
  }
  await pool.query("UPDATE media SET state='failed' WHERE key=$1", [media]);
  const failedBefore = await contents(id, media);
  const failed = await POST(event(id, { ...publishRequest, key: randomUUID() }));
  expect(failed.status).toBe(422);
  expect(await failed.json()).toEqual({ error: '发布确认未通过，请重新核对' });
  expect(await contents(id, media)).toEqual(failedBefore);
});
it('returns a safe unknown-result 503 for real database faults and rolls back publication side effects', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  const operationKey = randomUUID();
  await pool.query(
    `CREATE FUNCTION publish_injected_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.content_id='${id}'::uuid THEN RAISE EXCEPTION 'internal database detail'; END IF; RETURN NEW; END $$; CREATE TRIGGER publish_fault BEFORE INSERT ON publication_events FOR EACH ROW EXECUTE FUNCTION publish_injected_fault()`
  );
  const response = await POST(event(id, { ...publishRequest, key: operationKey }));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: '发布未完成，请查询结果' });
  expect(await contents(id, media)).toEqual(before);
  const lookup = event(id, null);
  lookup.url.searchParams.set('key', operationKey);
  expect(await (await GET(lookup)).json()).toEqual({ result: null });
});
it('preserves owner and Origin rejection before parsing publication input', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  const e = event(id, null);
  e.locals.owner = null;
  await expect(POST(e)).rejects.toMatchObject({ status: 401 });
  await expect(GET(e)).rejects.toMatchObject({ status: 401 });
  vi.stubEnv('PUBLIC_SITE_URL', 'http://publish.test');
  for (const origin of ['http://untrusted.test', 'http://publish.test']) {
    const requestEvent = event(id, null);
    requestEvent.locals.owner = null;
    requestEvent.request.headers.set('origin', origin);
    Object.assign(requestEvent, {
      route: { id: '/workspace/content/[id]/publish/api' },
      cookies: { get: () => undefined }
    });
    const response = await handle({
      event: requestEvent,
      resolve: async () => new Response('must not reach publication')
    } as Parameters<typeof handle>[0]);
    expect(response.status).toBe(origin === 'http://publish.test' ? 401 : 403);
  }
  expect(await contents(id, media)).toEqual(before);
});
it('returns a safe 503 when operation-result storage is unavailable instead of leaking a query failure', async () => {
  const { id, media } = await fixture(),
    before = await contents(id, media);
  const unavailable = new Pool({ connectionString: getTestDatabaseUrl(), options: pool.options.options });
  await unavailable.end();
  state.pool = unavailable;
  try {
    const lookup = event(id, null);
    lookup.url.searchParams.set('key', randomUUID());
    const response = await GET(lookup);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: '发布未完成，请查询结果' });
  } finally {
    state.pool = pool;
  }
  expect(await contents(id, media)).toEqual(before);
});
