import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { PublicationService } from '../../src/lib/server/publish/service.js';
import { getPublicDetail } from '../../src/lib/server/public-queries.js';
import { ContentStore } from '../../src/lib/server/content/store.js';
import { exportFromDatabase } from '../../src/lib/server/migration/export.js';
import { it, expect } from 'vitest';
import { randomUUID, generateKeyPairSync, randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { createBackupSet } from '../../src/lib/server/backup/sets.js';
import { runIsolatedRestore } from '../../src/lib/server/backup/restore.js';
import { initializeOwner, authenticatePassword } from '../../src/lib/server/auth/service.js';
import { getTestDatabaseUrl } from '../../scripts/integration-database.mjs';
it('restores a snapshot into a new database, excludes later changes and revokes sessions', async () => {
  const db = await testDatabase();
  const root = resolve('.local/verification/recovery-tests', randomUUID());
  await mkdir(root, { recursive: true, mode: 0o700 });
  const keys = generateKeyPairSync('ed25519'),
    key = randomBytes(32);
  await initializeOwner(db, { password: 'restore-owner-password' });
  await authenticatePassword(db, 'restore-owner-password');
  const repo = new ContentRepository(db),
    pub = new PublicationService(db),
    content = await repo.createContent('article');
  await repo.saveDraft(content, { title: 'restore-content', slug: 'restore-content', body: 'published body' }, 0);
  await pub.publishNow(content, { key: randomUUID(), revision: 1, expectedScheduleRevision: null });
  await repo.saveDraft(content, { body: 'private draft' }, 1);
  const before = randomUUID(),
    after = randomUUID();
  await db.query("INSERT INTO tags(id,name) VALUES($1,'snapshot-before')", [before]);
  try {
    const set = await createBackupSet({
      pool: db,
      backupRoot: root,
      encryptionKey: key,
      signingKey: keys.privateKey,
      keyId: 'test',
      afterSnapshot: async () => {
        await db.query("INSERT INTO tags(id,name) VALUES($1,'snapshot-after')", [after]);
      }
    });
    const connectionString = getTestDatabaseUrl();
    await expect(
      runIsolatedRestore({
        directory: set.directory,
        encryptionKey: key,
        publicKey: keys.publicKey,
        adminUrl: connectionString + '?host=remote.invalid',
        outputRoot: root
      })
    ).rejects.toThrow('查询参数');
    const report = await runIsolatedRestore({
      directory: set.directory,
      encryptionKey: key,
      publicKey: keys.publicKey,
      adminUrl: connectionString,
      outputRoot: root
    });
    expect(report.state).toBe('success');
    expect(report.database).toMatch(/^restore_/);
    const url = new URL(connectionString);
    url.pathname = '/' + report.database;
    const restored = new Pool({ connectionString: url.href });
    try {
      const out = resolve(root, 'exported-content');
      const exported = await exportFromDatabase(restored, {
        out,
        unreferencedOut: resolve(root, 'unreferenced-media')
      });
      expect(exported.counts.published).toBe(1);
      const store = new ContentStore(out);
      const detail = await getPublicDetail('article', 'restore-content', store);
      expect(detail && 'title' in detail ? detail.title : null).toBe('restore-content');
      expect(detail).toHaveProperty('payload.body', '\npublished body\n');
      expect(exported.counts.unpublishedDraftDiffs).toBe(1);
      const drafts = await new ContentStore(resolve(out, 'unpublished-draft-diffs')).getSnapshot();
      expect(drafts.drafts).toBe(1);
      expect(drafts.documents).toEqual([]);
      expect(
        (await restored.query('SELECT payload FROM drafts WHERE content_id=$1', [content])).rows[0].payload.body
      ).toBe('private draft');
      expect(set.manifest.files.map((file) => file.logicalName)).toEqual(['database.json']);
      expect((await restored.query('SELECT name FROM tags')).rows.map((r) => r.name)).toEqual(['snapshot-before']);
      expect((await restored.query('SELECT count(*) FROM sessions WHERE revoked_at IS NULL')).rows[0].count).toBe('0');
      expect((await restored.query("SELECT value FROM site_settings WHERE key='giscus'")).rows[0].value.enabled).toBe(
        false
      );
    } finally {
      await restored.end();
    }
  } finally {
    await db.end();
  }
}, 30000);
