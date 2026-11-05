import { builtinTools } from '$lib/content/builtin-tools';
import { siteIdentity } from '$lib/server/workspace/identity';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { getDb } from '$lib/server/db/client';
import { currentPublic } from '$lib/server/public-queries';
import type { LayoutServerLoad } from './$types';
export const load: LayoutServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': 'no-store' });
  const db = getDb();
  const [identity, tools, services] = await Promise.all([
    siteIdentity(db),
    db.query(`SELECT 1 FROM ${currentPublic} WHERE p.type='tool' LIMIT 1`),
    db.query(
      'SELECT 1 FROM service_links WHERE is_public=true AND public_name IS NOT NULL AND public_url IS NOT NULL LIMIT 1'
    )
  ]);
  return {
    siteUrl: runtimeConfigFromEnv().publicSiteUrl,
    identity,
    hasTools: builtinTools.length > 0 || !!tools.rowCount,
    hasPublicServices: !!services.rowCount
  };
};
