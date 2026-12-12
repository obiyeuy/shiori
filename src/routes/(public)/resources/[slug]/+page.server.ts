import { publicGiscusConfig } from '$lib/server/giscus';
import { getPublicDetail, publicDetailNavigation } from '$lib/server/public-queries';
import { getDb } from '$lib/server/db/client';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async ({ params, url }) => {
  const item = await getPublicDetail(getDb(), 'resource', params.slug);
  if (!item) throw error(404, '内容不存在');
  if ('redirect' in item) throw redirect(308, item.redirect);
  const [navigation, giscus] = await Promise.all([
    publicDetailNavigation(getDb(), item.content_id, 'resource', url.searchParams.get('series')),
    item.payload.commentsEnabled === true ? publicGiscusConfig(getDb()) : null
  ]);
  return { item, navigation, giscus };
};
