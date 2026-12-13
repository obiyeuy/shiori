import { publicTags } from '$lib/server/public-queries';
export const load = async () => ({ items: await publicTags() });
