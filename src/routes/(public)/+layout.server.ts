import { builtinTools } from '$lib/content/builtin-tools';
import { siteIdentity } from '$lib/server/workspace/identity';
import { readThemeStudio } from '$lib/server/workspace/themes';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { getDb } from '$lib/server/db/client';
import { getPublicServices } from '$lib/server/public-services';
import { currentPublic } from '$lib/server/public-queries';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store' });
  const db = getDb();
  const [identity, tools, services, studio] = await Promise.all([
    siteIdentity(db),
    db.query(`SELECT 1 FROM ${currentPublic} WHERE p.type='tool' LIMIT 1`),
    getPublicServices(db),
    readThemeStudio(db)
  ]);
  return {
    siteUrl: runtimeConfigFromEnv().publicSiteUrl,
    identity,
    hasTools: builtinTools.length > 0 || !!tools.rowCount,
    hasPublicServices: services.length > 0,
    themeStudio: {
      packs: studio.packs,
      activePublicThemeId: studio.activePublicPack.id,
      allowVisitorSwitch: studio.config.allowVisitorSwitch
    }
  };
};
