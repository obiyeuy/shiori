import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
  verify,
  type KeyObject
} from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, writeFile, readdir, stat, lstat, link } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const filename = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,200}$/)
  .refine((s) => s !== '.' && s !== '..');
const fileSchema = z
  .object({
    name: filename,
    logicalName: z.string().max(220),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    bytes: z.number().int().nonnegative(),
    encryptedBytes: z.number().int().nonnegative()
  })
  .strict();
export const backupManifestMaxBytes = 8 * 1024 * 1024;
export const manifestSchema = z
  .object({
    format: z.literal(1),
    id: z.string().uuid(),
    snapshotId: z.string().min(1),
    snapshotAt: z.string().datetime(),
    completedAt: z.string().datetime(),
    keyId: filename,
    cipher: z.literal('aes-256-gcm'),
    signature: z.literal('ed25519'),
    files: z.array(fileSchema).min(1),
    migrations: z.array(z.object({ name: filename, sha256: z.string() }))
  })
  .strict()
  .refine(
    (manifest) => Buffer.byteLength(JSON.stringify(manifest)) <= backupManifestMaxBytes,
    'Backup manifest exceeds the 8 MiB transfer limit'
  );
export type BackupManifest = z.infer<typeof manifestSchema>;
type BackupFile = BackupManifest['files'][number];
export type DatabaseDump = {
  tables: { name: string; rows: Record<string, unknown>[] }[];
  migrations: { name: string; sql: string }[];
};
function requireKey(key: Buffer) {
  if (key.length !== 32) throw new Error('backup key must be 32 bytes');
}
export function encrypt(data: Buffer, key: Buffer) {
  requireKey(key);
  const nonce = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, nonce);
  return Buffer.concat([nonce, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
}

// Plaintext passed to this private consumer is untrusted until this function resolves.
// Callers either discard it, buffer only database JSON, or write to an unpublished private file.
async function authenticateFile(
  directory: string,
  file: BackupFile,
  key: Buffer,
  consume: (chunk: Buffer) => void | Promise<void>
) {
  requireKey(key);
  const handle = await open(resolve(directory, file.name), 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size < 28) throw new Error('truncated backup');
    if (info.size !== file.encryptedBytes) throw new Error('backup checksum mismatch');
    const nonce = Buffer.alloc(12),
      tag = Buffer.alloc(16);
    if (
      (await handle.read(nonce, 0, 12, 0)).bytesRead !== 12 ||
      (await handle.read(tag, 0, 16, info.size - 16)).bytesRead !== 16
    )
      throw new Error('truncated backup');
    const digest = createHash('sha256').update(nonce),
      decipher = createDecipheriv('aes-256-gcm', key, nonce);
    decipher.setAuthTag(tag);
    let bytes = 0,
      encryptedBytes = 28;
    if (info.size > 28) {
      for await (const chunk of createReadStream('', {
        fd: handle.fd,
        autoClose: false,
        start: 12,
        end: info.size - 17
      })) {
        digest.update(chunk);
        encryptedBytes += chunk.length;
        const plain = decipher.update(chunk);
        bytes += plain.length;
        await consume(plain);
      }
    }
    const last = decipher.final();
    bytes += last.length;
    await consume(last);
    digest.update(tag);
    if (encryptedBytes !== file.encryptedBytes || digest.digest('hex') !== file.sha256)
      throw new Error('backup checksum mismatch');
    if (bytes !== file.bytes) throw new Error('backup size mismatch');
  } finally {
    await handle.close();
  }
}

export async function readManifest(directory: string, publicKey: KeyObject) {
  const path = resolve(directory, 'manifest.json');
  if ((await stat(path)).size > backupManifestMaxBytes)
    throw new Error('Backup manifest exceeds the 8 MiB transfer limit');
  const bytes = await readFile(path);
  if (!verify(null, bytes, publicKey, await readFile(resolve(directory, 'manifest.sig'))))
    throw new Error('invalid manifest signature');
  return { manifest: manifestSchema.parse(JSON.parse(bytes.toString())), digest: hash(bytes) };
}
async function verifyFiles(
  directory: string,
  key: Buffer,
  publicKey: KeyObject,
  allowIncomplete: boolean,
  loadDatabase: boolean
) {
  const { manifest, digest } = await readManifest(directory, publicKey);
  if (!allowIncomplete) {
    const complete = JSON.parse(await readFile(resolve(directory, 'complete.json'), 'utf8'));
    if (complete.digest !== digest) throw new Error('incomplete backup set');
  }
  const names = new Set<string>(),
    logicalNames = new Set<string>();
  let databaseFile: BackupFile | undefined;
  for (const file of manifest.files) {
    if (names.has(file.name) || logicalNames.has(file.logicalName)) throw new Error('duplicate logical file');
    names.add(file.name);
    logicalNames.add(file.logicalName);
    if (file.logicalName === 'database.json') databaseFile = file;
    else if (file.logicalName.startsWith('media/')) filename.parse(file.logicalName.slice(6));
  }
  if (!databaseFile) throw new Error('missing database');
  const chunks: Buffer[] = [];
  for (const file of manifest.files)
    await authenticateFile(directory, file, key, (chunk) => {
      if (loadDatabase && file === databaseFile) chunks.push(chunk);
    });
  return { manifest, digest, databaseBytes: loadDatabase ? Buffer.concat(chunks) : null };
}
export async function verifyBackupFiles(directory: string, key: Buffer, publicKey: KeyObject, allowIncomplete = false) {
  const { manifest, digest } = await verifyFiles(directory, key, publicKey, allowIncomplete, false);
  return { manifest, digest };
}
export async function verifyBackupSet(directory: string, key: Buffer, publicKey: KeyObject, allowIncomplete = false) {
  const { manifest, digest, databaseBytes } = await verifyFiles(directory, key, publicKey, allowIncomplete, true);
  // Existing database.json recovery remains compatible. Only this JSON document is parsed in memory.
  const database = JSON.parse(databaseBytes!.toString()) as DatabaseDump;
  if (!Array.isArray(database.tables) || !Array.isArray(database.migrations)) throw new Error('invalid database dump');
  if (
    database.migrations.some((m) => manifest.migrations.find((entry) => entry.name === m.name)?.sha256 !== hash(m.sql))
  )
    throw new Error('migration checksum mismatch');
  return { manifest, digest, database };
}
export async function restoreBackupFile(directory: string, file: BackupFile, key: Buffer, destination: string) {
  try {
    await lstat(destination);
    throw new Error('restore destination already exists');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  // A failed authentication leaves only a private pending file for inspection, never the trusted path.
  const pending = destination + '.pending-' + randomUUID(),
    output = await open(pending, 'wx', 0o600);
  try {
    await authenticateFile(directory, file, key, async (chunk) => {
      await output.writeFile(chunk);
    });
    await output.sync();
  } finally {
    await output.close();
  }
  // link publishes atomically without replacing a destination that appeared during authentication.
  // Keep the private staging hard link as a retained artifact; it does not duplicate file bytes.
  await link(pending, destination);
}
const receiptSchema = z
  .object({
    backupSetId: z.string().uuid(),
    manifestDigest: z.string().regex(/^[a-f0-9]{64}$/),
    verifiedAt: z.string().datetime(),
    fileCount: z.number().int().positive(),
    bytes: z.number().int().nonnegative(),
    device: filename,
    result: z.literal('success')
  })
  .strict();
export async function recordMacReceipt(root: string, raw: unknown, publicKey: KeyObject) {
  const receipt = receiptSchema.parse(raw);
  if (new Date(receipt.verifiedAt).getTime() > Date.now() + 300000) throw new Error('receipt clock invalid');
  const directory = resolve(root, receipt.backupSetId),
    { manifest, digest } = await readManifest(directory, publicKey);
  const complete = JSON.parse(await readFile(resolve(directory, 'complete.json'), 'utf8'));
  if (
    complete.digest !== digest ||
    receipt.manifestDigest !== digest ||
    receipt.fileCount !== manifest.files.length ||
    receipt.bytes !== manifest.files.reduce((n, f) => n + f.bytes, 0)
  )
    throw new Error('receipt does not match completed backup');
  const receiptRoot = resolve(root, 'receipts');
  await mkdir(receiptRoot, { recursive: true, mode: 0o700 });
  const path = resolve(receiptRoot, `${receipt.backupSetId}-${receipt.device}.json`);
  const record = { ...receipt, snapshotAt: manifest.snapshotAt, receivedAt: new Date().toISOString() };
  try {
    await writeFile(path, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    const old = JSON.parse(await readFile(path, 'utf8'));
    if (old.manifestDigest !== digest) throw new Error('conflicting receipt', { cause: e });
  }
  return record;
}
export async function latestReceipt(root: string, publicKey: KeyObject) {
  let files: string[];
  try {
    files = await readdir(resolve(root, 'receipts'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  const valid = [];
  for (const name of files) {
    if (!name.endsWith('.json')) continue;
    const raw = JSON.parse(await readFile(resolve(root, 'receipts', name), 'utf8'));
    const receipt = receiptSchema.parse(
      Object.fromEntries(Object.entries(raw).filter(([key]) => !['receivedAt', 'snapshotAt'].includes(key)))
    );
    const { manifest, digest } = await readManifest(resolve(root, receipt.backupSetId), publicKey);
    if (digest !== receipt.manifestDigest) throw new Error('invalid stored receipt');
    valid.push({ ...receipt, snapshotAt: manifest.snapshotAt, receivedAt: String(raw.receivedAt) });
  }
  return valid.sort((a, b) => b.snapshotAt.localeCompare(a.snapshotAt))[0] ?? null;
}
