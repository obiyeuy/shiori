import { afterEach, expect, it, vi } from 'vitest';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { encrypt, verifyBackupSet, restoreBackupFile, type BackupManifest } from '../../src/lib/server/backup/sets.js';
import { pullBackup } from '../../src/lib/server/backup/pull.js';

const guard = vi.hoisted(() => ({ rejectPayloadReads: false, racingDestination: '' }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    lstat: async (...args: Parameters<typeof actual.lstat>) => {
      try {
        return await Reflect.apply(actual.lstat, actual, args);
      } catch (error) {
        if (String(args[0]) === guard.racingDestination && (error as NodeJS.ErrnoException).code === 'ENOENT')
          await actual.writeFile(guard.racingDestination, 'concurrent original', { flag: 'wx' });
        throw error;
      }
    },
    readFile: async (...args: Parameters<typeof actual.readFile>) => {
      if (guard.rejectPayloadReads && String(args[0]).endsWith('.enc')) throw new Error('buffered backup payload read');
      return Reflect.apply(actual.readFile, actual, args);
    }
  };
});
afterEach(() => {
  guard.rejectPayloadReads = false;
  guard.racingDestination = '';
});
const keys = generateKeyPairSync('ed25519'),
  key = randomBytes(32);
const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
async function legacyFixture() {
  const directory = resolve('.local/backup-streaming-tests', randomUUID());
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const sql = 'CREATE TABLE legacy(id text)';
  const database = {
    tables: [{ name: 'legacy', rows: [{ id: '旧格式中文数据' }] }],
    migrations: [{ name: '0000_initial', sql }]
  };
  const payloads = [
    ['database.enc', 'database.json', Buffer.from(JSON.stringify(database))],
    ['media-0.enc', 'media/sample.bin', randomBytes(2 * 1024 * 1024)]
  ] as const;
  const files: BackupManifest['files'] = [];
  for (const [name, logicalName, plain] of payloads) {
    const data = encrypt(plain, key);
    await writeFile(resolve(directory, name), data, { flag: 'wx', mode: 0o600 });
    files.push({ name, logicalName, bytes: plain.length, encryptedBytes: data.length, sha256: hash(data) });
  }
  const manifest: BackupManifest = {
    format: 1,
    id: randomUUID(),
    snapshotId: 'legacy-snapshot',
    snapshotAt: new Date().toISOString(),
    completedAt: new Date().toISOString(),
    keyId: 'test',
    cipher: 'aes-256-gcm',
    signature: 'ed25519',
    files,
    migrations: [{ name: '0000_initial', sha256: hash(sql) }]
  };
  async function saveManifest() {
    const bytes = Buffer.from(JSON.stringify(manifest));
    await writeFile(resolve(directory, 'manifest.json'), bytes);
    await writeFile(resolve(directory, 'manifest.sig'), sign(null, bytes, keys.privateKey));
    await writeFile(resolve(directory, 'complete.json'), JSON.stringify({ digest: hash(bytes) }));
  }
  await saveManifest();
  return { directory, database, manifest, saveManifest, mediaHash: hash(payloads[1][2]) };
}

it('verifies existing format-1 payloads without reading encrypted files into memory', async () => {
  const fixture = await legacyFixture();
  guard.rejectPayloadReads = true;
  const verified = await verifyBackupSet(fixture.directory, key, keys.publicKey);
  expect(verified.database).toEqual(fixture.database);
  expect(verified.manifest.files).toHaveLength(2);
  // Media bytes are represented by the signed manifest, never retained together in a contents map.
  expect(verified).not.toHaveProperty('contents');
});

it('rejects an invalid GCM tag even when the signed checksum matches the modified payload', async () => {
  const fixture = await legacyFixture(),
    file = fixture.manifest.files[1];
  const encrypted = await readFile(resolve(fixture.directory, file.name));
  encrypted[encrypted.length - 1] ^= 1;
  await writeFile(resolve(fixture.directory, file.name), encrypted);
  file.sha256 = hash(encrypted);
  await fixture.saveManifest();
  guard.rejectPayloadReads = true;
  await expect(verifyBackupSet(fixture.directory, key, keys.publicKey)).rejects.toThrow(/authenticat|bad decrypt/i);
});

it('publishes streamed media only after authentication succeeds and retains failed pending output', async () => {
  const fixture = await legacyFixture(),
    file = fixture.manifest.files[1],
    target = resolve(fixture.directory, 'restored.bin');
  await restoreBackupFile(fixture.directory, file, key, target);
  expect((await stat(target)).size).toBe(file.bytes);
  expect(hash(await readFile(target))).toBe(fixture.mediaHash);
  const encrypted = await readFile(resolve(fixture.directory, file.name));
  encrypted[encrypted.length - 1] ^= 1;
  await writeFile(resolve(fixture.directory, file.name), encrypted);
  file.sha256 = hash(encrypted);
  const rejected = resolve(fixture.directory, 'rejected.bin');
  await expect(restoreBackupFile(fixture.directory, file, key, rejected)).rejects.toThrow(/authenticat|bad decrypt/i);
  await expect(stat(rejected)).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await readdir(fixture.directory)).some((name) => name.startsWith('rejected.bin.pending-'))).toBe(true);
});

it('preserves an existing media destination', async () => {
  const fixture = await legacyFixture(),
    target = resolve(fixture.directory, 'existing.bin');
  await writeFile(target, 'retained original');
  await expect(restoreBackupFile(fixture.directory, fixture.manifest.files[1], key, target)).rejects.toThrow(/exists/);
  expect(await readFile(target, 'utf8')).toBe('retained original');
});

it('preserves media created concurrently after the initial destination check', async () => {
  const fixture = await legacyFixture(),
    target = resolve(fixture.directory, 'concurrent.bin');
  guard.racingDestination = target;
  await expect(restoreBackupFile(fixture.directory, fixture.manifest.files[1], key, target)).rejects.toMatchObject({
    code: 'EEXIST'
  });
  expect(await readFile(target, 'utf8')).toBe('concurrent original');
  expect((await readdir(fixture.directory)).some((name) => name.startsWith('concurrent.bin.pending-'))).toBe(true);
});

it('resumes a pulled set by streaming hashes of existing payloads', async () => {
  const fixture = await legacyFixture(),
    localRoot = resolve(fixture.directory, 'local'),
    bin = resolve(fixture.directory, 'bin');
  await mkdir(bin, { mode: 0o700 });
  const ssh = `#!/usr/bin/env node\nimport {createReadStream} from 'node:fs';\nconst name=process.argv.at(-1).match(/\\/([^/']+)'$/)?.[1];\nif(!name)process.exit(2);\ncreateReadStream(process.env.TEST_BACKUP_REMOTE_ROOT+'/'+name).pipe(process.stdout);\n`;
  await writeFile(resolve(bin, 'ssh'), ssh, { mode: 0o700 });
  const oldPath = process.env.PATH,
    oldRoot = process.env.TEST_BACKUP_REMOTE_ROOT;
  process.env.PATH = bin + ':' + oldPath;
  process.env.TEST_BACKUP_REMOTE_ROOT = fixture.directory;
  try {
    const input = {
      host: 'backup.example',
      remoteRoot: '/remote-backups',
      localRoot,
      id: fixture.manifest.id,
      publicKey: keys.publicKey
    };
    const destination = await pullBackup(input);
    guard.rejectPayloadReads = true;
    expect(await pullBackup(input)).toBe(destination);

    // Replacing a local backup artifact with a symlink must be rejected on resume.
    guard.rejectPayloadReads = false;
    const { symlink, unlink } = await import('node:fs/promises');
    const targetPayload = resolve(destination, fixture.manifest.files[0].name);
    const outside = resolve(fixture.directory, 'outside-copy.enc');
    await writeFile(outside, await readFile(targetPayload));
    await unlink(targetPayload);
    await symlink(outside, targetPayload);
    await expect(pullBackup(input)).rejects.toThrow(/retained|symlink|differs/i);
  } finally {
    process.env.PATH = oldPath;
    if (oldRoot === undefined) delete process.env.TEST_BACKUP_REMOTE_ROOT;
    else process.env.TEST_BACKUP_REMOTE_ROOT = oldRoot;
  }
});
