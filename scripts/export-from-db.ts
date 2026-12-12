import { getDb } from '../src/lib/server/db/client.js';
import { exportFromDatabase } from '../src/lib/server/migration/export.js';
const args = process.argv.slice(2);
const option = (name: string) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const out = option('--out'),
  unreferencedOut = option('--unreferenced-out');
if (!out || !unreferencedOut)
  throw new Error(
    '用法：tsx scripts/export-from-db.ts --out <空目录> --unreferenced-out <独立空目录> [--media-root <旧本地媒体目录>]'
  );
const pool = getDb();
try {
  const report = await exportFromDatabase(pool, { out, unreferencedOut, mediaRoot: option('--media-root') });
  console.log(JSON.stringify({ counts: report.counts, warnings: report.warnings }, null, 2));
} finally {
  await pool.end();
}
