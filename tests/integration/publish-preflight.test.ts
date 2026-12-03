import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Pool } from 'pg';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { getTestDatabaseUrl } from '../../scripts/integration-database.mjs';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService, PreflightError } from '../../src/lib/server/publish/service.js';
import { MediaService } from '../../src/lib/server/media/service.js';

const pool = await testDatabase();
afterAll(() => pool.end());
const repo = new ContentRepository(pool);

it('reports normal field errors for revision zero without weakening revision checks', async () => {
  const id = await repo.createContent('article'),
    service = new PublicationService(pool);
  const empty = await service.runPreflight(id, 0);
  expect(empty.ok).toBe(false);
  expect(empty.errors.map((error) => error.field)).toEqual(expect.arrayContaining(['title', 'slug', 'body']));
  await expect(service.runPreflight(id, 1)).rejects.toBeInstanceOf(PreflightError);
  await repo.saveDraft(id, { title: '已保存', body: '正文', slug: 'saved-revision-check' }, 0);
  await expect(service.runPreflight(id, 0)).rejects.toBeInstanceOf(PreflightError);
  expect((await service.runPreflight(id, 1)).ok).toBe(true);
});

it('rejects unresolved inline upload markers even when the draft is otherwise publishable', async () => {
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '延迟图片', slug: 'pending-inline-image', body: `图片上传中_${randomUUID()}` }, 0);
  const service = new PublicationService(pool);
  const result = await service.runPreflight(id, 1);
  expect(result.ok).toBe(false);
  expect(result.errors).toContainEqual({ field: 'body', message: '正文中仍有未完成的图片上传，请完成或移除后再发布' });
  await expect(
    service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null })
  ).rejects.toBeInstanceOf(PreflightError);
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBeNull();
});

async function readyMedia(root: string, variants: ('display' | 'original')[] = ['display', 'original']) {
  const key = randomUUID();
  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  await pool.query("INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'fixture.png','image/png',$2,'ready')", [
    key,
    bytes.length
  ]);
  for (const variant of variants) {
    const fileKey = `${key}-${variant}.png`;
    await pool.query(
      "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes,provider,remote_key,remote_url,remote_album_id) VALUES($1,$2,NULL,'image/png',$4,'lsky',$3,'https://images.test/i/a.png',2)",
      [key, variant, fileKey, bytes.length]
    );
  }
  return key;
}

it('keeps rendered output and summary precedence without needing a media root for text', async () => {
  const service = new PublicationService(pool, '');
  const id = await repo.createContent('project');
  await repo.saveDraft(
    id,
    {
      title: '预检输出',
      slug: 'preflight-summary',
      body: '# 标题\n\n正文 **强调**',
      description: '  项目描述  ',
      summary: '  手写摘要  ',
      projectStatus: 'completed'
    },
    0
  );
  const first = await service.runPreflight(id, 1);
  expect(first).toMatchObject({
    ok: true,
    errors: [],
    summary: '手写摘要',
    media: [],
    alreadyPublic: [],
    document: {
      text: '标题 正文 强调',
      toc: [{ id: 'heading-1', text: '标题', depth: 1 }],
      hasContent: true,
      unresolved: []
    }
  });
  expect(first.document.html).toContain('<h1 id="heading-1">标题</h1>');
  expect(first.document.html).toContain('<strong>强调</strong>');
  await repo.saveDraft(id, { summary: '  ' }, 1);
  expect((await service.runPreflight(id, 2)).summary).toBe('项目描述');
  const article = await repo.createContent('article');
  const text = '🌱'.repeat(170);
  await repo.saveDraft(article, { title: '自动摘要', slug: 'preflight-unicode-summary', body: text }, 0);
  expect((await service.runPreflight(article, 1)).summary).toBe('🌱'.repeat(160));
});

it('preserves ordered unresolved-body, historical-slug and missing-tag errors and error identity', async () => {
  const service = new PublicationService(pool, '');
  const owner = await repo.createContent('article');
  await repo.saveDraft(owner, { title: '原地址', slug: 'preflight-reserved', body: '原正文' }, 0);
  await service.publishNow(owner, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(owner, { slug: 'preflight-owner-new' }, 1);
  await service.publishNow(owner, { key: randomUUID(), revision: 2, expectedScheduleRevision: null });
  const id = await repo.createContent('article');
  await repo.saveDraft(
    id,
    { title: '冲突', slug: 'preflight-reserved', body: '![本地图](./missing.png)', tags: [randomUUID()] },
    0
  );
  const result = await service.runPreflight(id, 1);
  expect(result.ok).toBe(false);
  expect(result.document.unresolved).toEqual(['./missing.png']);
  expect(result.errors).toEqual([
    { field: 'body', message: '正文没有可渲染内容' },
    { field: 'body', message: '未解析的媒体引用：./missing.png' },
    { field: 'slug', message: '地址已被当前或历史内容使用' },
    { field: 'tags', message: '标签不存在' }
  ]);
  await expect(
    service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null })
  ).rejects.toBeInstanceOf(PreflightError);
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBeNull();
});

it('uses the transaction connection for media in every publish path and preserves variant authorization', async () => {
  const root = await mkdtemp(join(tmpdir(), 'personal-site-preflight-single-'));
  const a = await readyMedia(root),
    b = await readyMedia(root);
  await pool.query("UPDATE media_variants SET public_at=now() WHERE media_key=$1 AND variant='display'", [a]);
  const tag = randomUUID();
  await pool.query('INSERT INTO tags(id,name) VALUES($1,$2)', [tag, '预检标签']);
  const single = new Pool({
    connectionString: getTestDatabaseUrl(),
    options: pool.options.options,
    max: 1,
    connectionTimeoutMillis: 200
  });
  try {
    const service = new PublicationService(single, root),
      content = new ContentRepository(single),
      media = new MediaService(single, root);
    const id = await content.createContent('project');
    const body = `![正文图](media:${a})\n\n[附件](media:${b}/original)`;
    await content.saveDraft(
      id,
      {
        title: '媒体项目',
        slug: 'preflight-media',
        body,
        description: '项目摘要',
        projectStatus: 'completed',
        cover: a,
        gallery: [b],
        tags: [tag]
      },
      0
    );
    const result = await service.runPreflight(id, 1);
    expect(result).toMatchObject({ ok: true, errors: [], summary: '项目摘要', alreadyPublic: [a, a] });
    expect(result.media).toEqual([
      { key: a, variant: 'display', description: '正文图' },
      { key: b, variant: 'original', description: '附件' },
      { key: a, variant: 'display', description: '封面' },
      { key: b, variant: 'display', description: '作品图' }
    ]);
    expect(result.document.html).toContain(`/media/public/${b}?variant=original`);
    await expect(media.authorizeMedia(false, b, 'original')).rejects.toThrow(/未公开/);
    const options = { key: randomUUID(), revision: 1, expectedScheduleRevision: null };
    const published = await service.publishNow(id, options);
    expect(await service.operationResult(id, options.key)).toEqual(published);
    expect(await service.publishNow(id, options)).toEqual(published);
    expect((await media.authorizeMedia(false, b, 'original')).mime).toBe('image/png');
    await expect(media.authorizeMedia(false, a, 'original')).rejects.toThrow(/未公开/);
    expect(
      (await single.query('SELECT name_snapshot FROM version_tags WHERE version_id=$1', [published.versionId])).rows
    ).toEqual([{ name_snapshot: '预检标签' }]);
    const scheduled = await service.createSchedule(id, {
      key: randomUUID(),
      revision: 1,
      expectedScheduleRevision: null,
      runAt: new Date(Date.now() + 60_000)
    });
    await content.saveDraft(id, { body: body + '\n\n排期新正文' }, 1);
    const updated = await service.updateSchedule(scheduled.id, scheduled.revision, 'version', 2);
    expect(updated.revision).toBe(scheduled.revision + 1);
    expect(await service.scanDueSchedules(new Date(Date.now() + 120_000))).toEqual({ completed: 1, failed: 0 });
    const row = (await single.query('SELECT summary,rendered_html FROM public_content WHERE content_id=$1', [id]))
      .rows[0];
    expect(row.summary).toBe('项目摘要');
    expect(row.rendered_html).toContain('排期新正文');
  } finally {
    await single.end();
  }
});

it('reports description and unreadable display errors instead of authorizing the original implicitly', async () => {
  const root = await mkdtemp(join(tmpdir(), 'personal-site-preflight-variants-'));
  const key = await readyMedia(root, ['original']);
  const id = await repo.createContent('article');
  await repo.saveDraft(id, { title: '原件媒体', slug: 'preflight-original-only', body: `![](media:${key})` }, 0);
  const result = await new PublicationService(pool, root).runPreflight(id, 1);
  expect(result.errors).toEqual([
    { field: 'body', message: '图片需要描述；装饰图请明确填写“装饰图”' },
    { field: 'body', message: `媒体 ${key} 指定文件不可读取；动画或附件请明确选择原文件公开` }
  ]);
  await repo.saveDraft(id, { body: `![原件说明](media:${key}/original)` }, 1);
  expect((await new PublicationService(pool, root).runPreflight(id, 2)).ok).toBe(true);
  await pool.query("UPDATE media_variants SET remote_url='invalid' WHERE media_key=$1", [key]);
  const unavailable = await new PublicationService(pool, '').runPreflight(id, 2);
  expect(unavailable.errors).toEqual([
    { field: 'body', message: `媒体 ${key} 指定文件不可读取；动画或附件请明确选择原文件公开` }
  ]);
});

it('rejects invalid schedule revisions and treats worker preflight failure as terminal while keeping the old public version', async () => {
  const root = await mkdtemp(join(tmpdir(), 'personal-site-preflight-worker-'));
  const key = await readyMedia(root, ['original']);
  const service = new PublicationService(pool, root);
  const id = await repo.createContent('note');
  await repo.saveDraft(id, { title: '排期保护', slug: 'preflight-worker', body: '旧公开正文' }, 0);
  const old = await service.publishNow(id, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(id, { body: `![原件](media:${key}/original)` }, 1);
  const scheduled = await service.createSchedule(id, {
    key: randomUUID(),
    revision: 2,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 60_000)
  });
  const before = (await pool.query('SELECT version_id,revision FROM schedules WHERE id=$1', [scheduled.id])).rows[0];
  await repo.saveDraft(id, { body: `![不可读展示图](media:${key})` }, 2);
  await expect(service.updateSchedule(scheduled.id, scheduled.revision, 'version', 3)).rejects.toBeInstanceOf(
    PreflightError
  );
  expect((await pool.query('SELECT version_id,revision FROM schedules WHERE id=$1', [scheduled.id])).rows[0]).toEqual(
    before
  );
  await pool.query("UPDATE media SET state='failed' WHERE key=$1", [key]);
  expect(await service.scanDueSchedules(new Date(Date.now() + 120_000))).toEqual({ completed: 0, failed: 1 });
  expect(
    (await pool.query('SELECT status,attempts,next_attempt_at,last_error FROM schedules WHERE id=$1', [scheduled.id]))
      .rows[0]
  ).toEqual({ status: 'failed', attempts: 1, next_attempt_at: null, last_error: `媒体 ${key} 尚未就绪` });
  expect(
    (await pool.query('SELECT public_version_id FROM content_items WHERE id=$1', [id])).rows[0].public_version_id
  ).toBe(old.versionId);
  expect((await pool.query('SELECT body_text FROM public_content WHERE content_id=$1', [id])).rows[0].body_text).toBe(
    '旧公开正文'
  );
});
