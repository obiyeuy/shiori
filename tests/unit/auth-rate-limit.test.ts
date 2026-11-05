import { afterEach, expect, it } from 'vitest';
import { newDb } from 'pg-mem';
import type { Pool } from 'pg';
import { allowLogin } from '../../src/lib/server/auth/rate-limit';

const pools: Pool[] = [];
function database(): Pool {
  const memory = newDb();
  memory.public.none(
    'CREATE TABLE rate_limits(key text PRIMARY KEY,count integer NOT NULL,reset_at timestamptz NOT NULL)'
  );
  const { Pool: MemoryPool } = memory.adapters.createPg();
  const pool = new MemoryPool() as Pool;
  pools.push(pool);
  return pool;
}
afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
});

it('keeps a repeatedly blocked source from locking out another login source', async () => {
  const db = database();
  for (let attempt = 0; attempt < 10; attempt++) expect(await allowLogin(db, 'attacker')).toBe(true);
  for (let attempt = 0; attempt < 110; attempt++) expect(await allowLogin(db, 'attacker')).toBe(false);
  expect(await allowLogin(db, 'owner-device')).toBe(true);
});

it('retains an account-wide ceiling across many independently allowed sources', async () => {
  const db = database();
  for (let source = 0; source < 10; source++)
    for (let attempt = 0; attempt < 10; attempt++) expect(await allowLogin(db, `source-${source}`)).toBe(true);
  expect(await allowLogin(db, 'another-source')).toBe(false);
});

it('allows login again after the source and account windows expire', async () => {
  const db = database();
  for (let attempt = 0; attempt < 10; attempt++) await allowLogin(db, 'device');
  expect(await allowLogin(db, 'device')).toBe(false);
  await db.query("UPDATE rate_limits SET reset_at=now()-interval '1 second'");
  expect(await allowLogin(db, 'device')).toBe(true);
});

it('keeps OAuth account protection separate from password account protection', async () => {
  const db = database();
  for (let source = 0; source < 10; source++)
    for (let attempt = 0; attempt < 10; attempt++) await allowLogin(db, `oauth-${source}`, 'github');
  expect(await allowLogin(db, 'new-oauth', 'github')).toBe(false);
  expect(await allowLogin(db, 'password-device', 'owner')).toBe(true);
});
