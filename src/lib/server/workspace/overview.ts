import type { Pool } from 'pg';
import type { PublicType } from '../../content/public.js';
import { publicPaths } from '../../content/public.js';
import { readStatus } from '../backup/status.js';
import { getContentStore, type ContentStore } from '../content/store.js';
import { getClippingStore, type ClippingFsStore } from '../clippings/fs-store.js';
export async function getWorkspaceOverview(
  pool: Pool,
  now = new Date(),
  store: ContentStore = getContentStore(),
  clippingStore: ClippingFsStore = getClippingStore()
) {
  const [snapshot, clippingSnapshot, serviceResult, contentSync, backups, remote, comments, storage] =
    await Promise.all([
      store.getSnapshot(),
      clippingStore.getSnapshot(),
      pool.query<{ id: string; name: string; url: string; status: string; status_updated_at: Date }>(
        'SELECT * FROM service_links ORDER BY name LIMIT 5'
      ),
      readStatus(process.env.BACKUP_STATUS_ROOT, 'content-sync', now),
      readStatus(process.env.BACKUP_STATUS_ROOT, 'server-backup', now),
      readStatus(process.env.BACKUP_STATUS_ROOT, 'mac-receipt', now),
      readStatus(process.env.BACKUP_STATUS_ROOT, 'giscus-export', now),
      readStatus(process.env.BACKUP_STATUS_ROOT, 'storage', now)
    ]);
  const byType = Object.fromEntries(
    (Object.keys(publicPaths) as PublicType[]).map((type) => {
      const published = snapshot.documents.filter((doc) => doc.row.type === type).length;
      const drafts = snapshot.draftsByType[type];
      return [type, { published, drafts, total: published + drafts }];
    })
  ) as Record<PublicType, { published: number; drafts: number; total: number }>;
  return {
    services: serviceResult.rows,
    counts: {
      published: snapshot.documents.length,
      drafts: snapshot.drafts,
      total: snapshot.documents.length + snapshot.drafts,
      clippings: clippingSnapshot.documents.length,
      byType
    },
    contentLoadedAt: snapshot.loadedAt,
    contentWarnings: [...snapshot.warnings, ...clippingSnapshot.warnings],
    contentSync,
    backups,
    remote,
    comments,
    storage
  };
}
