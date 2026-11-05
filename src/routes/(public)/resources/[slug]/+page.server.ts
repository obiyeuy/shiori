import { publicGiscusConfig } from '$lib/server/giscus';
import { getPublicDetail, publicDetailNavigation } from '$lib/server/public-queries';
import { getDb } from '$lib/server/db/client';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async ({ params, url }) => {
  const item = await getPublicDetail(getDb(), 'resource', params.slug);
  if (!item) throw error(404, '内容不存在');
  if ('redirect' in item) throw redirect(308, item.redirect);
  return {
    item,
    navigation: await publicDetailNavigation(getDb(), item.content_id, 'resource', url.searchParams.get('series')),
    giscus: item.payload.commentsEnabled === true ? await publicGiscusConfig(getDb()) : null
  };
};
