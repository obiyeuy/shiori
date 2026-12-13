import { error } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getClippingStore } from '$lib/server/clippings/fs-store';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const params = event.url.searchParams;
  const filter = {
    q: params.get('q') ?? '',
    host: params.get('host') ?? '',
    tag: params.get('tag') ?? '',
    collection: params.get('collection') ?? '',
    archived: params.get('archived') === 'yes',
    page: Number(params.get('page') || 1)
  };
  let result;
  try {
    result = await getClippingStore().list(filter);
  } catch {
    throw error(400, '筛选条件无效，请重新选择');
  }
  return { ...result, filter, clippingContext: { total: result.facets.count, attention: result.facets.attention } };
};
