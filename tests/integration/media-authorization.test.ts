import { it, expect, afterAll } from 'vitest';
import { access, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { testMediaService } from '../helpers/lsky.js';
const pool = await testDatabase();
afterAll(() => pool.end());
const makeBytes = () =>
  sharp({ create: { width: 10, height: 10, channels: 4, background: '#fff' } })
    .png()
    .toBuffer();
it('uploads an image without a local file and preserves logical publication authorization', async () => {
  const root = await mkdtemp(join(tmpdir(), 'site-no-local-images-'));
  const originalRoot = process.env.MEDIA_ROOT;
  process.env.MEDIA_ROOT = join(root, 'never-created');
  try {
    const service = testMediaService(pool);
    const bytes = await makeBytes();
    const item = await service.stageUpload({ name: 'screenshot.png', bytes });
    expect(item.state).toBe('ready');
    expect(item.url).toMatch(/^https:\/\/images\.test\/i\//);
    await expect(access(process.env.MEDIA_ROOT)).rejects.toThrow();
    const rows = (await pool.query('SELECT * FROM media_variants WHERE media_key=$1', [item.key])).rows;
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.file_key === null && r.provider === 'lsky' && r.remote_url === item.url)).toBe(true);
    await expect(service.authorizeMedia(false, item.key, 'display')).rejects.toThrow(/未公开/);
    expect((await service.authorizeMedia(true, item.key, 'original')).url).toBe(item.url);
    await pool.query("UPDATE media_variants SET public_at=now() WHERE media_key=$1 AND variant='display'", [item.key]);
    expect((await service.authorizeMedia(false, item.key, 'display')).url).toBe(item.url);
    await expect(service.authorizeMedia(false, item.key, 'original')).rejects.toThrow(/未公开/);
    await expect(service.authorizeMedia(true, '../x', 'original')).rejects.toThrow();
  } finally {
    if (originalRoot === undefined) delete process.env.MEDIA_ROOT;
    else process.env.MEDIA_ROOT = originalRoot;
  }
});
it('failed remote uploads do not leave dangling media records', async () => {
  const service = testMediaService(pool, async () => Response.json({ status: false, message: 'failure' }));
  await expect(service.stageUpload({ name: 'remote-failure.png', bytes: await makeBytes() })).rejects.toThrow(
    /上传失败/
  );
  expect((await pool.query("SELECT * FROM media WHERE name='remote-failure.png'")).rowCount).toBe(0);
});
it('requires image host configuration instead of silently falling back to disk', async () => {
  const { MediaService } = await import('../../src/lib/server/media/service.js');
  await expect(
    new MediaService(pool).stageUpload({ name: 'missing-config.png', bytes: await makeBytes() })
  ).rejects.toThrow(/配置图床/);
});
