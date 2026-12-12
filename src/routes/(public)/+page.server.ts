import { getHomeData } from '$lib/server/public-queries';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async () => getHomeData();
