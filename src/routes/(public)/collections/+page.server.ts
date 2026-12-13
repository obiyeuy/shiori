import { publicSeries } from '$lib/server/public-queries';
export const load = async () => ({ items: await publicSeries('collection') });
