import { expect, it, vi } from 'vitest';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool, QueryResult } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { createBackupSet, verifyBackupSet } from '../../src/lib/server/backup/sets.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    readFile: async (...args: Parameters<typeof actual.readFile>) => {
      if (/\.(enc|bin)$/.test(String(args[0]))) throw new Error('backup payload must be streamed');
      return Reflect.apply(actual.readFile, actual, args);
    }
  };
});

it('exports large tables through bounded snapshot batches and preserves later-write exclusion', async () => {
  const db = await testDatabase(),
    root = resolve('.local/backup-streaming-tests', randomUUID()),
    mediaRoot = resolve(root, 'media');
  await mkdir(mediaRoot, { recursive: true, mode: 0o700 });
  await db.query("INSERT INTO tags(id,name) SELECT gen_random_uuid(),'batch-'||n FROM generate_series(1,1201) n");
  const client = await db.connect(),
    query = client.query.bind(client) as (text: string) => Promise<QueryResult>;
  vi.spyOn(client, 'query').mockImplementation((async (text: string) => {
    const result = await query(text);
    if (result.rows.length > 250) throw new Error('backup row batch exceeded 250');
    return result;
  }) as typeof client.query);
  const snapshotPool = { connect: async () => client } as unknown as Pool,
    keys = generateKeyPairSync('ed25519'),
    key = randomBytes(32);
  const mediaId = randomUUID();
  await writeFile(resolve(mediaRoot, 'sample.bin'), randomBytes(4 * 1024 * 1024), { flag: 'wx', mode: 0o600 });
  await db.query(
    "INSERT INTO media(key,name,mime,bytes,state) VALUES($1,'large','application/octet-stream',4194304,'pending')",
    [mediaId]
  );
  await db.query(
    "INSERT INTO media_variants(media_key,variant,file_key,mime,bytes) VALUES($1,'original','sample.bin','application/octet-stream',4194304)",
    [mediaId]
  );
  try {
    const set = await createBackupSet({
      pool: snapshotPool,
      mediaRoot,
      backupRoot: root,
      encryptionKey: key,
      signingKey: keys.privateKey,
      keyId: 'test',
      afterSnapshot: async () => {
        await db.query("INSERT INTO tags(id,name) VALUES(gen_random_uuid(),'later-tag')");
      }
    });
    const verified = await verifyBackupSet(set.directory, key, keys.publicKey),
      tags = verified.database.tables.find((table) => table.name === 'tags')!.rows;
    expect(tags).toHaveLength(1201);
    expect(tags.some((tag) => tag.name === 'later-tag')).toBe(false);
    expect(set.manifest.files.find((file) => file.logicalName === 'media/sample.bin')?.bytes).toBe(4 * 1024 * 1024);
  } finally {
    await db.end();
  }
});
