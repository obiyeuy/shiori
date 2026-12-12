import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { getWorkspaceOverview } from '$lib/server/workspace/overview';
import { getContentStore } from '$lib/server/content/store';
import { getClippingStore } from '$lib/server/clippings/fs-store';
import type { Actions, PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  return getWorkspaceOverview(getDb());
};
export const actions: Actions = {
  reload: async (event) => {
    requireOwner(event);
    await Promise.all([getContentStore().forceReload(), getClippingStore().forceReload()]);
    return { success: '内容索引已重新扫描并刷新' };
  }
};
