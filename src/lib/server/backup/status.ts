import { mkdir, readdir, readFile, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { summarizeOperation } from '../operations/status.js';
import type { OperationalStatus } from '../content/types.js';
export const streams = ['server-backup', 'mac-receipt', 'giscus-export', 'storage', 'content-sync'] as const;
export type StatusStream = (typeof streams)[number];
export type StatusRecord = {
  state: 'running' | 'success' | 'failure';
  eventAt: string;
  collectedAt: string;
  detail?: string;
  backupSetId?: string;
};
export async function writeStatus(root: string, stream: StatusStream, record: StatusRecord) {
  if (!streams.includes(stream)) throw new Error('invalid status stream');
  await mkdir(resolve(root, stream), { recursive: true, mode: 0o750 });
  await writeFile(resolve(root, stream, `${Date.now()}-${randomUUID()}.json`), JSON.stringify(record), {
    flag: 'wx',
    mode: 0o640
  });
}
type Summary = { newest?: StatusRecord; success?: StatusRecord; failure?: StatusRecord; maxTimestamp: number };
type CachedHistory = { dirId: string; signature: string; scannedAt: number; files: Set<string>; summary: Summary };
// Collectors append immutable wx files. Directory metadata avoids rescanning history
// on every workspace visit; periodically rebuild to notice out-of-band file edits.
const histories = new Map<string, CachedHistory>();
const rebuildAfterMs = 5 * 60_000;
function include(summary: Summary, record: StatusRecord) {
  if (!summary.newest || Date.parse(record.collectedAt) > Date.parse(summary.newest.collectedAt))
    summary.newest = record;
  if (
    record.state === 'success' &&
    (!summary.success || Date.parse(record.eventAt) > Date.parse(summary.success.eventAt))
  )
    summary.success = record;
  if (
    record.state === 'failure' &&
    (!summary.failure || Date.parse(record.collectedAt) > Date.parse(summary.failure.collectedAt))
  )
    summary.failure = record;
  summary.maxTimestamp = Math.max(summary.maxTimestamp, Date.parse(record.eventAt), Date.parse(record.collectedAt));
}
async function history(directory: string): Promise<Summary> {
  const metadata = await stat(directory, { bigint: true });
  const dirId = `${metadata.dev}:${metadata.ino}`;
  const signature = `${dirId}:${metadata.mtimeNs}:${metadata.ctimeNs}`;
  const previous = histories.get(directory),
    clock = Date.now();
  if (previous && previous.signature === signature && clock - previous.scannedAt < rebuildAfterMs)
    return previous.summary;
  const names = (await readdir(directory)).filter((name) => /^[0-9]+-[a-f0-9-]+\.json$/.test(name));
  const files = new Set(names);
  const incremental =
    previous &&
    previous.dirId === dirId &&
    clock - previous.scannedAt < rebuildAfterMs &&
    [...previous.files].every((name) => files.has(name));
  const summary: Summary = incremental ? { ...previous.summary } : { maxTimestamp: -Infinity };
  for (const name of names) {
    if (incremental && previous.files.has(name)) continue;
    const raw = JSON.parse(await readFile(resolve(directory, name), 'utf8')) as StatusRecord;
    if (
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      !['running', 'success', 'failure'].includes(raw.state) ||
      typeof raw.eventAt !== 'string' ||
      typeof raw.collectedAt !== 'string' ||
      !Number.isFinite(Date.parse(raw.eventAt)) ||
      !Number.isFinite(Date.parse(raw.collectedAt))
    )
      throw new Error('invalid status record');
    include(summary, raw);
  }
  histories.delete(directory);
  histories.set(directory, { dirId, signature, scannedAt: incremental ? previous.scannedAt : clock, files, summary });
  if (histories.size > 32) histories.delete(histories.keys().next().value!);
  return summary;
}
export async function readStatus(
  root: string | undefined,
  stream: StatusStream,
  now = new Date()
): Promise<OperationalStatus> {
  const empty: OperationalStatus = {
    state: 'unconfigured',
    eventAt: null,
    collectedAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    detail: null
  };
  if (!root) return empty;
  try {
    const { newest, success, failure, maxTimestamp } = await history(resolve(root, stream));
    if (!newest) return { ...empty, state: 'no-record' };
    if (maxTimestamp > +now || !Number.isFinite(+now)) throw new Error('invalid status time');
    const selected =
      stream === 'mac-receipt' && newest.state === 'success' && success
        ? { ...success, collectedAt: newest.collectedAt }
        : newest;
    const status = summarizeOperation(
      { ...selected, lastSuccessAt: success?.eventAt, lastFailureAt: failure?.eventAt },
      now,
      stream === 'storage' ? 300000 : 26 * 3600000
    );
    status.detail = typeof selected.detail === 'string' ? selected.detail.slice(0, 500) : null;
    return status;
  } catch (e) {
    return { ...empty, state: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'no-record' : 'read-failure' };
  }
}
