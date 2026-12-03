import { error } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { ClippingService } from '$lib/server/clippings/service';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const params = event.url.searchParams;
  const filter = {
    q: params.get('q') ?? '',
    host: params.get('host') ?? '',
    tag: params.get('tag') ?? '',
    collection: params.get('collection') ?? '',
    status: params.get('status') ?? '',
    archived: params.get('archived') === 'yes',
    page: Number(params.get('page') || 1)
  };
  let result;
  try {
    result = await new ClippingService(getDb()).list(filter);
  } catch {
    throw error(400, '筛选条件无效，请重新选择');
  }
  return { ...result, filter, clippingContext: { total: result.facets.count, attention: result.facets.attention } };
};
