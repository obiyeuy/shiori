import { builtinTools } from '$lib/content/builtin-tools';
import { siteIdentity } from '$lib/server/workspace/identity';
import { readThemeStudio } from '$lib/server/workspace/themes';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { getDb } from '$lib/server/db/client';
import { getPublicServices } from '$lib/server/public-services';
import { getContentStore } from '$lib/server/content/store';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ setHeaders, locals }) => {
  setHeaders({ 'cache-control': 'private, no-cache' });
  const db = getDb();
  const [identity, snapshot, services, studio] = await Promise.all([
    siteIdentity(db),
    getContentStore().getSnapshot(),
    getPublicServices(db),
    readThemeStudio(db)
  ]);
  return {
    siteUrl: runtimeConfigFromEnv().publicSiteUrl,
    identity,
    hasTools: builtinTools.length > 0 || snapshot.documents.some((document) => document.row.type === 'tool'),
    hasPublicServices: services.length > 0,
    isOwner: Boolean(locals.owner),
    themeStudio: {
      packs: studio.packs,
      activePublicThemeId: studio.activePublicPack.id,
      allowVisitorSwitch: studio.config.allowVisitorSwitch
    }
  };
};
