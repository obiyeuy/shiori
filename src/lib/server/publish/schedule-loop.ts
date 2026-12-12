import type { Pool } from 'pg';
import { PublicationService } from './service.js';

export type ScheduleLoopOptions = {
  scan: () => Promise<Record<string, unknown>>;
  recordFailure: () => Promise<unknown>;
  log?: (line: string) => void;
  intervalMs?: number;
};

/**
 * Scan due schedules now and then every `intervalMs`. Scans never overlap, failures are recorded
 * and retried next round. Each schedule is claimed under a row lock with a revision check, so a
 * second scanner (e.g. during a rolling switch) cannot publish the same version twice.
 */
export async function scanOnce({ scan, recordFailure, log = console.log }: ScheduleLoopOptions): Promise<void> {
  try {
    log(JSON.stringify({ at: new Date().toISOString(), ...(await scan()) }));
  } catch {
    console.error('排期扫描失败，下一轮重试');
    await recordFailure().catch(() => undefined);
  }
}

export function startScheduleLoop(options: ScheduleLoopOptions) {
  const intervalMs = options.intervalMs ?? 30_000;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  const tick = () => scanOnce(options);
  const loop = () => {
    if (stopped) return;
    running = tick().finally(() => {
      running = undefined;
      if (!stopped) timer = setTimeout(loop, intervalMs);
    });
  };
  loop();
  return {
    /** Stop scheduling further scans and wait for an in-flight scan to finish. */
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    }
  };
}

export function scheduleOptionsForPool(pool: Pool, intervalMs?: number): ScheduleLoopOptions {
  const service = new PublicationService(pool);
  return {
    intervalMs,
    scan: () => service.scanDueSchedules(),
    recordFailure: () =>
      pool.query(
        "INSERT INTO operation_status(key,event_at,collected_at,last_failure_at,state) VALUES('schedule-scan',now(),now(),now(),'failure') ON CONFLICT(key) DO UPDATE SET event_at=now(),collected_at=now(),last_failure_at=now(),state='failure'"
      )
  };
}

export const scheduleLoopForPool = (pool: Pool, intervalMs?: number) =>
  startScheduleLoop(scheduleOptionsForPool(pool, intervalMs));
