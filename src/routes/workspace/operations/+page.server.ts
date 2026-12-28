import { requireOwner } from '$lib/server/auth/require-owner';
import { readStatus, streams } from '$lib/server/backup/status';
import { getContentHealth } from '$lib/server/operations/content-health';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const [records, contentHealth] = await Promise.all([
    Promise.all(streams.map(async (key) => ({ key, status: await readStatus(process.env.BACKUP_STATUS_ROOT, key) }))),
    getContentHealth()
  ]);
  return { records, contentHealth };
};
