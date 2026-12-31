import { readStatus } from '../backup/status.js';
import type { OperationalStatus, OperationalState } from '../content/types.js';
const states: OperationalState[] = [
  'unconfigured',
  'no-record',
  'running',
  'success',
  'failure',
  'stale',
  'read-failure',
  'unknown'
];
export function summarizeOperation(record: unknown, now = new Date(), freshForMs = 26 * 3600000): OperationalStatus {
  const empty = {
    state: 'no-record' as OperationalState,
    eventAt: null,
    collectedAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    detail: null
  };
  if (record === null) return empty;
  if (typeof record !== 'object' || !record || Array.isArray(record) || !Number.isFinite(+now))
    return { ...empty, state: 'read-failure' };
  const value = record as Record<string, unknown>;
  if (!states.includes(value.state as OperationalState)) return { ...empty, state: 'read-failure' };
  const result: OperationalStatus = { ...empty, state: value.state as OperationalState };
  for (const key of ['eventAt', 'collectedAt', 'lastSuccessAt', 'lastFailureAt'] as const) {
    const raw = value[key];
    if (raw != null) {
      if (typeof raw !== 'string' && !(raw instanceof Date)) return { ...empty, state: 'read-failure' };
      const date = raw instanceof Date ? new Date(raw.getTime()) : new Date(raw);
      if (!Number.isFinite(+date) || +date > +now) return { ...empty, state: 'read-failure' };
      result[key] = date;
    }
  }
  if (result.state === 'success' && (!result.eventAt || !result.collectedAt)) return { ...result, state: 'unknown' };
  if (
    result.state === 'success' &&
    ((result.eventAt && +now - +result.eventAt > freshForMs) ||
      (result.collectedAt && +now - +result.collectedAt > freshForMs))
  )
    result.state = 'stale';
  if (result.state === 'running' && result.eventAt && +now - +result.eventAt > 2 * 3600000) result.state = 'unknown';
  return result;
}
/** Read-only status directory; keys and backup payloads are never exposed to Web. */
export async function getOperationalStatus(now = new Date()): Promise<OperationalStatus> {
  return readStatus(process.env.BACKUP_STATUS_ROOT, 'server-backup', now);
}
