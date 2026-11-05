import { getDb } from '$lib/server/db/client';
import { requireOwner } from '$lib/server/auth/require-owner';
import { publicGiscusConfig } from '$lib/server/giscus';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  return {
    config: await publicGiscusConfig(getDb()),
    items: (
      await getDb().query<{ id: string; title: string; enabled: boolean }>(
        "SELECT c.id,COALESCE(d.payload->>'title','未命名') title,COALESCE((d.payload->>'commentsEnabled')::boolean,false) enabled FROM content_items c LEFT JOIN drafts d ON d.content_id=c.id WHERE c.type IN ('article','note','project') AND NOT c.archived ORDER BY d.updated_at DESC NULLS LAST LIMIT 20"
      )
    ).rows
  };
};
