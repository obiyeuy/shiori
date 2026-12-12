import { Pool, type PoolConfig } from 'pg';
import { runtimeConfigFromEnv } from '../config.js';
export function createDbPool(config: PoolConfig = {}): Pool {
  const runtime = runtimeConfigFromEnv();
  const pool = new Pool({
    ...(runtime.databaseParameters ?? { connectionString: runtime.databaseUrl }),
    ssl: runtime.databaseSsl ? { rejectUnauthorized: true } : undefined,
    // Public pages run up to ~8 queries concurrently and the schedule loop shares this process.
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    ...config
  });
  // pg-pool emits 'error' when an idle client dies (database restart, network drop). Without a
  // listener Node treats it as an uncaught exception and exits; the pool already discards the
  // broken client and reconnects on the next query, so logging is all that is needed here.
  pool.on('error', (error: Error & { code?: string }) => {
    console.error(`[db] idle client error${error.code ? ` (${error.code})` : ''}: ${error.message}`);
  });
  return pool;
}
let shared: Pool | undefined;
export function getDb(): Pool {
  return (shared ??= createDbPool());
}
