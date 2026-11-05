import { getDb } from '$lib/server/db/client';
import { getPublicServices } from '$lib/server/public-services';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ services: await getPublicServices(getDb()) });
