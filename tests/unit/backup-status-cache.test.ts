import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { it, expect, vi } from 'vitest';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual, readFile: vi.fn(actual.readFile), readdir: vi.fn(actual.readdir) };
});
import { readFile, readdir } from 'node:fs/promises';
import { readStatus, writeStatus } from '../../src/lib/server/backup/status.js';

it('reuses immutable status history and reads only newly appended records', async () => {
  const root = resolve('.local/status-cache-tests', randomUUID());
  const now = new Date('2026-10-20T12:00:00Z');
  await writeStatus(root, 'server-backup', {
    state: 'success',
    eventAt: '2026-10-20T10:00:00Z',
    collectedAt: '2026-10-20T10:01:00Z'
  });
  expect((await readStatus(root, 'server-backup', now)).state).toBe('success');
  vi.mocked(readFile).mockClear();
  vi.mocked(readdir).mockClear();
  expect((await readStatus(root, 'server-backup', new Date('2026-10-23T12:00:00Z'))).state).toBe('stale');
  expect(readFile).not.toHaveBeenCalled();
  expect(readdir).not.toHaveBeenCalled();
  await writeStatus(root, 'server-backup', {
    state: 'failure',
    eventAt: '2026-10-20T11:00:00Z',
    collectedAt: '2026-10-20T11:01:00Z'
  });
  const failed = await readStatus(root, 'server-backup', now);
  expect(failed.state).toBe('failure');
  expect(failed.lastSuccessAt?.toISOString()).toBe('2026-10-20T10:00:00.000Z');
  expect(readFile).toHaveBeenCalledTimes(1);
});

it('revalidates cached dates for each caller and retries an incomplete record', async () => {
  const root = resolve('.local/status-cache-tests', randomUUID());
  await writeStatus(root, 'storage', {
    state: 'success',
    eventAt: '2026-10-20T10:00:00Z',
    collectedAt: '2026-10-20T10:00:00Z'
  });
  expect((await readStatus(root, 'storage', new Date('2026-10-20T10:01:00Z'))).state).toBe('success');
  expect((await readStatus(root, 'storage', new Date('2026-10-19T10:01:00Z'))).state).toBe('read-failure');
  const stream = resolve(root, 'giscus-export');
  await mkdir(stream, { recursive: true });
  const file = resolve(stream, `123-${randomUUID()}.json`);
  await writeFile(file, 'incomplete');
  expect((await readStatus(root, 'giscus-export')).state).toBe('read-failure');
  await writeFile(
    file,
    JSON.stringify({ state: 'success', eventAt: '2026-10-20T09:00:00Z', collectedAt: '2026-10-20T09:00:00Z' })
  );
  expect((await readStatus(root, 'giscus-export', new Date('2026-10-20T10:00:00Z'))).state).toBe('success');
});
