import { readFile, readdir, lstat, realpath, unlink, rmdir } from 'node:fs/promises';
import { resolve, sep, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { createDbPool } from '../src/lib/server/db/client.js';

// A one-time migration cleanup, never invoked by the Web process or a scheduler.
const pool = createDbPool();
try {
  const rootValue = process.env.LSKY_MIGRATION_ROOT;
  const receiptPath = process.env.LSKY_MIGRATION_RECEIPT;
  if (!rootValue || !receiptPath) throw new Error('Migration root and receipt required');
  const info = await lstat(rootValue).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  const root = info ? await realpath(rootValue) : resolve(rootValue);
  if (root === resolve('/') || root !== resolve(rootValue) || (info && (!info.isDirectory() || info.isSymbolicLink())))
    throw new Error('Unsafe migration directory');
  const entries = JSON.parse(await readFile(receiptPath, 'utf8')) as {
    mediaKey: string;
    variant: string;
    localPath: string;
    sha256: string;
    url: string;
    remoteKey: string;
  }[];
  if (!entries.length) throw new Error('Empty migration receipt');
  const paths = new Set(entries.map((item) => item.localPath));
  if (paths.size !== entries.length) throw new Error('Duplicate path in migration receipt');
  const files = info ? await readdir(root, { withFileTypes: true }) : [];
  if (files.some((file) => !file.isFile() || !paths.has(resolve(root, file.name))))
    throw new Error('Directory contains files outside the verified migration receipt');
  const remainingPaths = new Set(files.map((file) => resolve(root, file.name)));
  for (const item of entries) {
    const path = resolve(item.localPath);
    if (!path.startsWith(root + sep) || path !== resolve(root, basename(path))) throw new Error('Unsafe receipt path');
    const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
    if (remainingPaths.has(path)) {
      const local = await lstat(path);
      if (!local.isFile() || local.isSymbolicLink() || local.dev !== info?.dev)
        throw new Error('Not a regular local image on the migration filesystem');
      if (digest(await readFile(path)) !== item.sha256) throw new Error('Local file changed after migration');
    }
    const row = (
      await pool.query("SELECT * FROM media_variants WHERE media_key=$1 AND variant=$2 AND provider='lsky'", [
        item.mediaKey,
        item.variant
      ])
    ).rows[0];
    if (!row || row.file_key !== null || row.remote_url !== item.url || row.remote_key !== item.remoteKey)
      throw new Error('Remote registration does not match the cleanup receipt');
    const response = await fetch(item.url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!response.ok || digest(new Uint8Array(await response.arrayBuffer())) !== item.sha256)
      throw new Error('Remote image failed the final integrity check');
  }
  // Complete every check above before removing the first original.
  if (process.argv[2] !== '--delete-local') {
    console.log(JSON.stringify({ verified: paths.size, deleted: 0, alreadyDeleted: paths.size - remainingPaths.size }));
  } else {
    for (const path of remainingPaths) await unlink(path);
    if (info) await rmdir(root);
    console.log(
      JSON.stringify({
        verified: paths.size,
        deleted: remainingPaths.size,
        alreadyDeleted: paths.size - remainingPaths.size,
        directoryRemoved: true
      })
    );
  }
} finally {
  await pool.end();
}
