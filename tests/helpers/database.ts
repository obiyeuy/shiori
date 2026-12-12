import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { testDatabaseParameters } from '../../scripts/integration-database.mjs';
export async function testDatabase(): Promise<Pool> {
  const parameters = testDatabaseParameters();
  const admin = new Pool(parameters);
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
  } finally {
    await admin.end();
  }
  const pool = new Pool({ ...parameters, options: `-c search_path=${schema}` });
  try {
    await pool.query(
      'CREATE TABLE schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())'
    );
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
      const sql = await readFile('drizzle/' + name + '.sql', 'utf8');
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)', [
        name,
        createHash('sha256').update(sql).digest('hex')
      ]);
    }
    return pool;
  } catch (e) {
    await pool.end();
    throw e;
  }
  // Retain schemas for inspection; no test cleanup deletes user files or directories.
}
