import { createDbPool } from '../src/lib/server/db/client.js';
import { scanOnce, scheduleLoopForPool, scheduleOptionsForPool } from '../src/lib/server/publish/schedule-loop.js';
// Standalone scanner. The web process runs the same loop itself when SCHEDULE_IN_PROCESS=true,
// so this worker is only needed for deployments that keep scheduling in a separate container.
const pool = createDbPool();
if (process.argv.includes('--once')) {
  try {
    await scanOnce(scheduleOptionsForPool(pool));
  } finally {
    await pool.end();
  }
} else {
  const loop = scheduleLoopForPool(pool);
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      await loop.stop();
      await pool.end().catch(() => undefined);
    });
}
