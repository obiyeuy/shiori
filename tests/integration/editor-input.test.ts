import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';

const state = vi.hoisted(() => ({ pool: null as Pool | null }));
vi.mock('$lib/server/db/client', () => ({ getDb: () => state.pool }));
vi.mock('$lib/server/content/repository', () => import('../../src/lib/server/content/repository.js'));
vi.mock('$lib/server/content/editor', () => import('../../src/lib/server/content/editor.js'));
vi.mock('$lib/server/markdown/render', () => import('../../src/lib/server/markdown/render.js'));
vi.mock('$lib/server/auth/require-owner', () => import('../../src/lib/server/auth/require-owner.js'));
vi.mock('$lib/server/content/editor-input', () => import('../../src/lib/server/content/editor-input.js'));
import { POST } from '../../src/routes/workspace/content/[id]/edit/api/+server.js';
import { handle } from '../../src/hooks.server.js';

const pool = await testDatabase();
state.pool = pool;
afterAll(() => pool.end());
const repo = new ContentRepository(pool),
  publish = new PublicationService(pool, '');
type Event = Parameters<typeof POST>[0];
function event(id: string, input: unknown, owner = true, raw?: string): Event {
  return {
    params: { id },
    locals: { owner: owner ? { userId: randomUUID(), sessionId: randomUUID(), reauthenticatedAt: new Date() } : null },
    request: new Request(`http://editor.test/workspace/content/${id}/edit/api`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://editor.test' },
      body: raw ?? JSON.stringify(input)
    })
  } as unknown as Event;
}
async function fixture() {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '旧公开内容', slug: `editor-${id}`, body: '旧公开正文' }, 0);
  await publish.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await publish.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 3_600_000)
  });
  const media = randomUUID();
  await pool.query("INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'draft.png','image/png',1,'ready')", [
    media
  ]);
  await repo.saveDraft(id, { title: '编辑稿', body: `![草稿引用](media:${media})` }, 1);
  await pool.query("UPDATE drafts SET checkpoint_at=now()-interval '11 minutes' WHERE content_id=$1", [id]);
  return id;
}
async function contents(id: string) {
  const tables = ['drafts', 'versions', 'media_references', 'public_content', 'schedules'] as const;
  const rows: Record<string, unknown> = {
    content: (await pool.query('SELECT * FROM content_items WHERE id=$1', [id])).rows
  };
  for (const table of tables)
    rows[table] = (
      await pool.query(
        `SELECT * FROM ${table} WHERE content_id=$1 ORDER BY ${table === 'public_content' ? 'content_id' : 'id'}`,
        [id]
      )
    ).rows;
  return rows;
}

it('rejects an array patch at the real HTTP save boundary without advancing the draft revision', async () => {
  const id = await fixture(),
    before = await contents(id);
  const response = await POST(event(id, { action: 'save', patch: [], revision: 2 }));
  const revision = (await pool.query('SELECT revision FROM drafts WHERE content_id=$1', [id])).rows[0].revision;
  expect({ status: response.status, revision }).toEqual({ status: 400, revision: 2 });
  expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
  expect(await contents(id)).toEqual(before);
});
it('rejects an array patch in direct repository calls without changing references or publication state', async () => {
  const id = await fixture(),
    before = await contents(id);
  await expect(repo.saveDraft(id, [], 2)).rejects.toThrow('编辑请求格式无效');
  expect(await contents(id)).toEqual(before);
});
it('rejects non-string preview input instead of converting an object into Markdown', async () => {
  const id = await fixture(),
    before = await contents(id);
  const response = await POST(event(id, { action: 'preview', body: { text: 'should not render' } }));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
  expect(await contents(id)).toEqual(before);
});
it('returns a stable input error for a null request instead of exposing a TypeError', async () => {
  const id = await fixture(),
    before = await contents(id);
  const response = await POST(event(id, null));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
  expect(await contents(id)).toEqual(before);
});

const invalidRequests: unknown[] = [
  [],
  'text',
  42,
  true,
  { action: 'save', revision: 2 },
  ...[null, 0, false, '', [], [{}]].map((patch) => ({ action: 'save', patch, revision: 2 })),
  ...[null, false, 12, [], {}].map((body) => ({ action: 'preview', body })),
  { action: 'preview' },
  ...[-1, 1.5, '2', null, Number.MAX_SAFE_INTEGER + 1].flatMap((revision) => [
    { action: 'save', patch: {}, revision },
    { action: 'snapshot', revision },
    { action: 'restore', versionId: '01234567-89ab-4def-8123-456789abcdef', revision }
  ]),
  { action: 'snapshot' },
  ...[null, 1, 'not-a-uuid', '01234567-89AB-4DEF-8123-456789ABCDEF'].map((versionId) => ({
    action: 'restore',
    versionId,
    revision: 2
  })),
  { action: 'restore', revision: 2 },
  { action: 'save', patch: {}, revision: 2, unexpected: true },
  { action: 'preview', body: '正文', unexpected: true },
  { action: 'snapshot', revision: 2, source: 'publish' },
  { action: 'restore', versionId: '01234567-89ab-4def-8123-456789abcdef', revision: 2, unexpected: true }
];
it.each(invalidRequests.map((input, index) => ({ input, index })))(
  'rejects malformed edit request $index and leaves all stored state unchanged',
  async ({ input }) => {
    const id = await fixture(),
      before = await contents(id);
    const response = await POST(event(id, input));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: '编辑请求格式无效' });
    expect(await contents(id)).toEqual(before);
  }
);
it.each([null, undefined, 0, false, '', new Date(), Object.create({ title: 'inherited' })])(
  'rejects an invalid direct patch shape (%s)',
  async (patch) => {
    const id = await fixture(),
      before = await contents(id);
    await expect(repo.saveDraft(id, patch, 2)).rejects.toThrow('编辑请求格式无效');
    expect(await contents(id)).toEqual(before);
  }
);

it.each([
  { title: 42 },
  { body: [] },
  { tags: ['not-a-uuid'] },
  { gallery: [] },
  { unknownField: 'must not disappear' }
])('rejects invalid draft fields without silently cleaning the patch (%j)', async (patch) => {
  const id = await fixture(),
    before = await contents(id);
  const response = await POST(event(id, { action: 'save', patch, revision: 2 }));
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: 'invalid draft' });
  expect(await contents(id)).toEqual(before);
});
it('keeps empty object patches and empty or textual previews compatible', async () => {
  const id = await fixture();
  const draft = (await pool.query('SELECT * FROM drafts WHERE content_id=$1', [id])).rows[0];
  const empty = await POST(event(id, { action: 'preview', body: '' }));
  expect(empty.status).toBe(200);
  expect(await empty.json()).toMatchObject({ html: '', text: '', hasContent: false, media: [] });
  const preview = await POST(event(id, { action: 'preview', body: '**合法预览**' }));
  expect(preview.status).toBe(200);
  expect(await preview.json()).toMatchObject({ html: '<p><strong>合法预览</strong></p>', text: '合法预览' });
  const saved = await POST(event(id, { action: 'save', patch: {}, revision: 2 }));
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({ revision: 3, savedAt: expect.any(String) });
  const next = (await pool.query('SELECT * FROM drafts WHERE content_id=$1', [id])).rows[0];
  expect(next.payload).toEqual(draft.payload);
  expect(next.checkpoint_at).toEqual(draft.checkpoint_at);
});
it('saves revision zero, snapshots, and restores the complete payload through the real handler', async () => {
  const id = await repo.createContent('article');
  const saved = await POST(
    event(id, { action: 'save', patch: { title: '第一稿', body: '原正文', slug: 'editor-valid' }, revision: 0 })
  );
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({ revision: 1 });
  const snapshot = await POST(event(id, { action: 'snapshot', revision: 1 }));
  expect(snapshot.status).toBe(200);
  const { versionId } = await snapshot.json();
  expect(versionId).toMatch(/^[0-9a-f-]{36}$/);
  const changed = await POST(
    event(id, { action: 'save', patch: { body: '新正文', summary: '后加摘要' }, revision: 1 })
  );
  expect(changed.status).toBe(200);
  const restored = await POST(event(id, { action: 'restore', versionId, revision: 2 }));
  expect(restored.status).toBe(200);
  expect(await restored.json()).toEqual({ revision: 3 });
  const draft = (await pool.query('SELECT payload FROM drafts WHERE content_id=$1', [id])).rows[0].payload;
  expect(draft.body).toBe('原正文');
  expect(draft).not.toHaveProperty('summary');
  const before = await contents(id);
  const stale = await POST(event(id, { action: 'restore', versionId, revision: 2 }));
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ kind: 'conflict', serverRevision: 3, serverDraft: draft });
  expect(await contents(id)).toEqual(before);
});
it('returns one successful save and one real 409 for concurrent confirmed edits', async () => {
  const id = await fixture(),
    before = await contents(id);
  const responses = await Promise.all(
    ['甲', '乙'].map((title) => POST(event(id, { action: 'save', patch: { title }, revision: 2 })))
  );
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const row = (await pool.query('SELECT revision,payload FROM drafts WHERE content_id=$1', [id])).rows[0];
  expect(row.revision).toBe(3);
  const conflict = await responses.find((r) => r.status === 409)!.json();
  expect(conflict).toMatchObject({ kind: 'conflict', localRevision: 2, serverRevision: 3, serverDraft: row.payload });
  const after = await contents(id);
  expect(after.content).toEqual(before.content);
  expect(after.schedules).toEqual(before.schedules);
  expect(after.public_content).toEqual(before.public_content);
  expect(
    (await pool.query("SELECT count(*)::int AS count FROM versions WHERE content_id=$1 AND source='checkpoint'", [id]))
      .rows[0].count
  ).toBe(1);
});
it('sanitizes malformed JSON and database exceptions while retaining business errors', async () => {
  const id = await fixture(),
    before = await contents(id);
  const malformed = await POST(event(id, undefined, true, '{'));
  expect(malformed.status).toBe(400);
  expect(await malformed.json()).toEqual({ error: '编辑请求格式无效' });
  await pool.query(
    `CREATE FUNCTION editor_injected_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.content_id='${id}'::uuid THEN RAISE EXCEPTION 'internal database detail'; END IF; RETURN NEW; END $$; CREATE TRIGGER editor_fault BEFORE INSERT OR UPDATE ON drafts FOR EACH ROW EXECUTE FUNCTION editor_injected_fault()`
  );
  const failed = await POST(event(id, { action: 'save', patch: { title: '不能提交' }, revision: 2 }));
  expect(failed.status).toBe(400);
  expect(await failed.json()).toEqual({ error: '编辑操作失败，请重试' });
  expect(await contents(id)).toEqual(before);
  const missing = await POST(event(id, { action: 'restore', versionId: randomUUID(), revision: 2 }));
  expect(missing.status).toBe(400);
  expect(await missing.json()).toEqual({ error: '版本不存在' });
  const changed = await POST(event(id, { action: 'snapshot', revision: 1 }));
  expect(changed.status).toBe(400);
  expect(await changed.json()).toEqual({ error: '修订已变化，请重新核对' });
  const unknown = await POST(event(id, { action: 'unknown' }));
  expect(unknown.status).toBe(400);
  expect(await unknown.json()).toEqual({ error: '未知操作' });
});
it('keeps owner authentication and the real Origin hook ahead of edit parsing', async () => {
  const id = await fixture(),
    before = await contents(id);
  await expect(POST(event(id, null, false))).rejects.toMatchObject({ status: 401 });
  vi.stubEnv('PUBLIC_SITE_URL', 'http://editor.test');
  vi.stubEnv('SESSION_SECRET', 'editor-input-test-secret-at-least-32-chars');
  try {
    for (const origin of ['http://untrusted.test', 'http://editor.test']) {
      const requestEvent = event(id, null, false);
      requestEvent.request.headers.set('origin', origin);
      Object.assign(requestEvent, {
        route: { id: '/workspace/content/[id]/edit/api' },
        url: new URL(requestEvent.request.url),
        cookies: { get: () => undefined }
      });
      const response = await handle({
        event: requestEvent,
        resolve: async () => new Response('must not reach editor')
      } as Parameters<typeof handle>[0]);
      expect(response.status).toBe(origin === 'http://editor.test' ? 401 : 403);
      expect(await response.text()).toBe(origin === 'http://editor.test' ? '请先登录' : '请求来源无效');
    }
  } finally {
    vi.unstubAllEnvs();
  }
  expect(await contents(id)).toEqual(before);
});
it.each([null, false, 0, ''])('does not silently discard an invalid patch type (%s)', async (type) => {
  const id = await fixture(),
    before = await contents(id);
  const response = await POST(event(id, { action: 'save', patch: { type }, revision: 2 }));
  expect(response.status).toBe(400);
  expect(await contents(id)).toEqual(before);
});
it('rejects invalid direct-call revision numbers before creating a checkpoint or rewriting references', async () => {
  const id = await fixture(),
    before = await contents(id);
  for (const revision of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    await expect(repo.saveDraft(id, { body: '不能写入' }, revision)).rejects.toThrow('编辑请求格式无效');
    expect(await contents(id)).toEqual(before);
  }
});
