import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { verify, type KeyObject, createHash } from 'node:crypto';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { manifestSchema, backupManifestMaxBytes } from './sets.js';
export async function pullBackup(input: {
  host: string;
  remoteRoot: string;
  localRoot: string;
  id: string;
  publicKey: KeyObject;
}) {
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9@._-]*$/.test(input.host) ||
    !/^\/[a-zA-Z0-9/_-]+$/.test(input.remoteRoot) ||
    input.remoteRoot.includes('/../') ||
    !/^[a-f0-9-]{36}$/.test(input.id)
  )
    throw new Error('invalid transfer endpoint');
  const local = resolve(input.localRoot, input.id);
  await mkdir(local, { recursive: true, mode: 0o700 });
  async function transfer<T>(name: string, consume: (stdout: Readable) => Promise<T>) {
    const child = spawn(
      'ssh',
      ['-o', 'BatchMode=yes', input.host, `cat -- '${input.remoteRoot}/${input.id}/${name}'`],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    let spawnError: Error | undefined;
    const finished = new Promise<number | null>((resolveExit) => {
      child.once('error', (error) => {
        spawnError = error;
      });
      child.once('close', resolveExit);
    });
    try {
      const result = await consume(child.stdout);
      if ((await finished) !== 0 || spawnError) throw new Error('read-only SSH transfer failed');
      return result;
    } catch (error) {
      child.kill();
      await finished;
      throw error;
    }
  }
  // Only small signed/control documents are buffered. Payload files have no fixed size ceiling.
  async function fetchMetadata(name: string, limit: number) {
    return transfer(name, async (stdout) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of stdout) {
        bytes += chunk.length;
        if (bytes > limit) throw new Error('backup metadata too large');
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    });
  }
  async function retainWrite(name: string, bytes: Buffer) {
    const target = resolve(local, name);
    try {
      await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const info = await lstat(target);
      if (!info.isFile() || info.size !== bytes.length || !(await readFile(target)).equals(bytes))
        throw new Error('existing transfer differs; retained for inspection', { cause: e });
    }
  }
  const manifestBytes = await fetchMetadata('manifest.json', backupManifestMaxBytes),
    signature = await fetchMetadata('manifest.sig', 4096);
  if (!verify(null, manifestBytes, input.publicKey, signature)) throw new Error('invalid transfer signature');
  const manifest = manifestSchema.parse(JSON.parse(manifestBytes.toString()));
  if (manifest.id !== input.id) throw new Error('set mismatch');
  await retainWrite('manifest.json', manifestBytes);
  await retainWrite('manifest.sig', signature);
  const names = new Set<string>();
  for (const file of manifest.files) {
    if (names.has(file.name) || ['manifest.json', 'manifest.sig', 'complete.json'].includes(file.name))
      throw new Error('duplicate transfer file');
    names.add(file.name);
    const path = resolve(local, file.name);
    let exists = false;
    try {
      const info = await lstat(path);
      if (!info.isFile() || info.size !== file.encryptedBytes)
        throw new Error('existing transfer differs; retained for inspection');
      exists = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const digest = createHash('sha256');
    let bytes = 0;
    if (exists) {
      for await (const chunk of createReadStream(path)) {
        bytes += chunk.length;
        digest.update(chunk);
      }
    } else
      await transfer(file.name, async (stdout) => {
        const meter = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            bytes += chunk.length;
            if (bytes > file.encryptedBytes) {
              callback(new Error('transfer size mismatch'));
              return;
            }
            digest.update(chunk);
            callback(null, chunk);
          }
        });
        await pipeline(stdout, meter, createWriteStream(path, { flags: 'wx', mode: 0o600 }));
      });
    if (bytes !== file.encryptedBytes || digest.digest('hex') !== file.sha256)
      throw new Error('transfer checksum mismatch');
  }
  const complete = await fetchMetadata('complete.json', 64 * 1024),
    manifestDigest = createHash('sha256').update(manifestBytes).digest('hex');
  if (JSON.parse(complete.toString()).digest !== manifestDigest) throw new Error('incomplete backup set');
  await retainWrite('complete.json', complete);
  return local;
}
