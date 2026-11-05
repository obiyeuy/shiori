import { getDb } from '$lib/server/db/client';
import { publicSeries } from '$lib/server/public-queries';
export const load = async () => ({ items: await publicSeries(getDb(), 'collection') });
