import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';
import { readServices } from '../public-services.js';
import type { PublicType } from '../../content/public.js';
import { publicPaths } from '../../content/public.js';
import { readStatus } from '../backup/status.js';
import { getContentStore, type ContentStore } from '../content/store.js';
import { getClippingStore, type ClippingFsStore } from '../clippings/fs-store.js';

function sanitizeWarningPath(path: string, roots: string[]): string {
  for (const base of roots) {
    if (path === base) return '内容根目录';
    const rel = relative(base, path);
    if (rel === '') return '内容根目录';
    if (!rel.startsWith('..') && !isAbsolute(rel)) return rel.split(sep).join('/');
  }
  const match = path.match(/(?:^|\/)((?:articles|notes|moments|projects|tools|resources|clippings)\/.*)$/);
  if (match && !match[1].split('/').includes('..')) return match[1];
  return '内容根目录';
}

export async function getWorkspaceOverview(
  now = new Date(),
  store: ContentStore = getContentStore(),
  clippingStore: ClippingFsStore = getClippingStore()
) {
  const [
    snapshot,
    clippingSnapshot,
    contentSync,
    backups,
    remote,
    comments,
    storage,
    contentPhysical,
    clippingPhysical
  ] = await Promise.all([
    store.getSnapshot(),
    clippingStore.getSnapshot(),
    readStatus(process.env.BACKUP_STATUS_ROOT, 'content-sync', now),
    readStatus(process.env.BACKUP_STATUS_ROOT, 'server-backup', now),
    readStatus(process.env.BACKUP_STATUS_ROOT, 'mac-receipt', now),
    readStatus(process.env.BACKUP_STATUS_ROOT, 'giscus-export', now),
    readStatus(process.env.BACKUP_STATUS_ROOT, 'storage', now),
    realpath(store.root).catch(() => store.root),
    realpath(clippingStore.root).catch(() => clippingStore.root)
  ]);
  const contentRoots = [...new Set([contentPhysical, store.root])];
  const clippingRoots = [...new Set([clippingPhysical, clippingStore.root])];
  const byType = Object.fromEntries(
    (Object.keys(publicPaths) as PublicType[]).map((type) => {
      const published = snapshot.documents.filter((doc) => doc.row.type === type).length;
      const drafts = snapshot.draftsByType[type];
      return [type, { published, drafts, total: published + drafts }];
    })
  ) as Record<PublicType, { published: number; drafts: number; total: number }>;
  return {
    services: readServices(),
    counts: {
      published: snapshot.documents.length,
      drafts: snapshot.drafts,
      total: snapshot.documents.length + snapshot.drafts,
      clippings: clippingSnapshot.documents.length,
      byType
    },
    contentLoadedAt: snapshot.loadedAt,
    contentWarnings: [
      ...snapshot.warnings.map((warning) => ({
        ...warning,
        path: sanitizeWarningPath(warning.path, contentRoots)
      })),
      ...clippingSnapshot.warnings.map((warning) => ({
        ...warning,
        path: sanitizeWarningPath(warning.path, clippingRoots)
      }))
    ],
    contentSync,
    backups,
    remote,
    comments,
    storage
  };
}
