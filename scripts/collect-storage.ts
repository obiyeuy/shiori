import { statfs, realpath, stat } from 'node:fs/promises';
import { writeStatus } from '../src/lib/server/backup/status.js';
const root = process.env.BACKUP_STATUS_ROOT;
if (!root) throw new Error('BACKUP_STATUS_ROOT required');
const now = new Date().toISOString();
try {
  const paths = [process.env.MEDIA_ROOT, process.env.BACKUP_ROOT, process.env.DATABASE_STORAGE_PATH].filter(
    (value): value is string => !!value
  );
  if (!paths.length) throw new Error('no paths');
  const filesystems = new Map<string, { free: number; total: number }>();
  for (const path of paths) {
    const canonical = await realpath(path);
    const sample = await statfs(canonical);
    const id = String((await stat(canonical)).dev);
    filesystems.set(id, { free: sample.bavail * sample.bsize, total: sample.blocks * sample.bsize });
  }
  const free = Math.min(...[...filesystems.values()].map((s) => s.free)),
    ratio = Math.min(...[...filesystems.values()].map((s) => (s.total ? s.free / s.total : 0)));
  await writeStatus(root, 'storage', {
    state: ratio < 0.1 ? 'failure' : 'success',
    eventAt: now,
    collectedAt: now,
    detail: `已采集 ${filesystems.size} 个文件系统；最少剩余 ${free} 字节，最低可用比例 ${(ratio * 100).toFixed(1)}%`
  });
} catch {
  await writeStatus(root, 'storage', {
    state: 'failure',
    eventAt: now,
    collectedAt: now,
    detail: '容量采集失败，不能确认新增媒体可用空间'
  });
  process.exitCode = 1;
}
