import { getPublicUpdates } from '$lib/server/public-queries';
import { getDb } from '$lib/server/db/client';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async ({ url }) => {
  const page = Number(url.searchParams.get('page') ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) error(400, '无效页码');
  return getPublicUpdates(getDb(), page);
};
