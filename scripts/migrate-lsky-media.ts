import { createDbPool } from '../src/lib/server/db/client.js';
import { loadImageHost } from '../src/lib/server/media/settings.js';
import { uploadToLsky } from '../src/lib/server/media/lsky.js';
import { readFile, stat, realpath, open, rename, unlink } from 'node:fs/promises';
import { resolve, sep, dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';

type Entry = { mediaKey: string; variant: string; localPath: string; sha256: string; url: string; remoteKey: string };

async function saveReceipt(path: string, receipt: Entry[]) {
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  const output = await open(temporaryPath, 'wx', 0o600);
  try {
    try {
      await output.writeFile(JSON.stringify(receipt, null, 2));
      await output.sync();
    } finally {
      await output.close();
    }
    await rename(temporaryPath, path);
    const directory = await open(dirname(resolve(path)), 'r');
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  } finally {
    await unlink(temporaryPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

const pool = createDbPool();
const mode = process.argv[2] ?? '--check';
if (!['--check', '--upload'].includes(mode)) throw new Error('Usage: migrate-lsky-media.ts --check|--upload');
const rootValue = process.env.LSKY_MIGRATION_ROOT;
const receiptPath = process.env.LSKY_MIGRATION_RECEIPT;
if (!rootValue || !receiptPath) throw new Error('LSKY_MIGRATION_ROOT and LSKY_MIGRATION_RECEIPT required');
try {
  let root: string | undefined;
  const config = await loadImageHost(pool);
  const rows = (
    await pool.query(
      'SELECT v.*,m.name,m.mime AS original_mime FROM media_variants v JOIN media m ON m.key=v.media_key ORDER BY v.media_key,v.variant'
    )
  ).rows;
  const receipt: Entry[] = await readFile(receiptPath, 'utf8')
    .then((s) => JSON.parse(s) as Entry[])
    .catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
  const initialReceiptCount = receipt.length;
  for (const row of rows) {
    if (!row.mime.startsWith('image/'))
      throw new Error('Non-image media present; migration will not delete attachments');
    if (row.provider === 'lsky') continue;
    root ??= await realpath(rootValue);
    const path = await realpath(resolve(root, row.file_key));
    if (!path.startsWith(root + sep)) throw new Error('Media path escaped migration root');
    const info = await stat(path);
    if (!info.isFile() || info.size !== Number(row.bytes)) throw new Error('Local media bytes do not match metadata');
    if (mode === '--check') continue;
    const bytes = await readFile(path);
    const ext = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/avif': 'avif'
    }[row.mime as string];
    if (!ext) throw new Error('Unsupported image type');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const previous = receipt.find(
      (item) => item.mediaKey === row.media_key && item.variant === row.variant && item.sha256 === sha256
    );
    let remote = previous ? { url: previous.url, remoteKey: previous.remoteKey } : null;
    for (let attempt = 0; !remote; attempt++) {
      try {
        remote = await uploadToLsky(
          { bytes, mime: row.mime, filename: `${row.media_key}-${row.variant}.${ext}` },
          config
        );
      } catch (error) {
        if (attempt >= 3 || !(error instanceof Error) || !error.message.includes('频率')) throw error;
        console.log('Upload rate limit reached; waiting 30 seconds before retrying.');
        await new Promise((resolve) => setTimeout(resolve, 30_000));
      }
    }
    const downloaded = await fetch(remote.url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!downloaded.ok) throw new Error('Remote image cannot be downloaded');
    const result = Buffer.from(await downloaded.arrayBuffer());
    if (createHash('sha256').update(result).digest('hex') !== sha256) throw new Error('Remote image hash mismatch');
    const item = {
      mediaKey: row.media_key,
      variant: row.variant,
      localPath: path,
      sha256,
      url: remote.url,
      remoteKey: remote.remoteKey
    };
    if (!previous) receipt.push(item);
    await saveReceipt(receiptPath, receipt);
    await pool.query(
      "UPDATE media_variants SET provider='lsky',remote_key=$3,remote_url=$4,remote_album_id=$5,file_key=NULL WHERE media_key=$1 AND variant=$2 AND provider='local'",
      [row.media_key, row.variant, remote.remoteKey, remote.url, config.albumId]
    );
    if (row.variant === 'display') {
      const meta = await sharp(bytes, { animated: true }).metadata();
      await pool.query('UPDATE media SET width=$2,height=$3 WHERE key=$1', [
        row.media_key,
        meta.width,
        meta.pageHeight ?? meta.height
      ]);
    }
    console.log(`Migrated ${receipt.length}: ${row.media_key}/${row.variant}`);
  }
  console.log(
    JSON.stringify({
      mode,
      total: rows.length,
      migrated: receipt.length - initialReceiptCount,
      remainingLocal: Number(
        (await pool.query("SELECT count(*) AS n FROM media_variants WHERE provider='local'")).rows[0].n
      )
    })
  );
} finally {
  await pool.end();
}
