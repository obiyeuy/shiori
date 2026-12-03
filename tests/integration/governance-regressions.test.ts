import { afterAll, expect, it } from 'vitest';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { testMediaService } from '../helpers/lsky.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
const pool = await testDatabase();
afterAll(() => pool.end());
it('does not expose another publication API from the draft repository', () => {
  const repo = new ContentRepository(pool);
  for (const name of ['publish', 'publishFixture', 'getPublicVersionBySlug', 'getCurrentPublicBySlug'])
    expect(name in repo).toBe(false);
});
it('rolls back metadata if the external image cannot be registered and reports that the remote copy remains', async () => {
  const service = testMediaService(pool);
  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } })
    .png()
    .toBuffer();
  await pool.query(`CREATE FUNCTION fail_original_registration() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.variant='original' THEN RAISE EXCEPTION 'injected registration failure'; END IF; RETURN NEW; END $$;
 CREATE TRIGGER registration_fault BEFORE INSERT ON media_variants FOR EACH ROW EXECUTE FUNCTION fail_original_registration()`);
  await expect(service.stageUpload({ name: 'registration-failure.png', bytes })).rejects.toThrow(/图床已接收图片/);
  expect((await pool.query("SELECT * FROM media WHERE name='registration-failure.png'")).rowCount).toBe(0);
  expect((await pool.query('SELECT * FROM media_variants')).rowCount).toBe(0);
});
