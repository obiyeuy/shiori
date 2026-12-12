import { readFile } from 'node:fs/promises';
import { createDbPool } from '../src/lib/server/db/client.js';
import { applyMigration } from '../src/lib/server/db/migrate.js';
const pool = createDbPool();
try {
  for (const name of [
    '0000_initial',
    '0001_content_pipeline',
    '0002_public_search',
    '0003_workspace',
    '0004_public_search_details',
    '0005_workspace_organizing',
    '0006_public_private_services',
    '0007_service_http_entries',
    '0008_lsky_media',
    '0009_web_clippings',
    '0010_clipping_import',
    '0011_public_read_indexes'
  ]) {
    const sql = await readFile(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');
    console.log(name, await applyMigration(pool, name, sql));
  }
} catch {
  console.error('Migration failed; stop rollout and inspect the migration in an isolated database.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
