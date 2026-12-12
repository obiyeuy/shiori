import { getPublicServices } from '$lib/server/public-services';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
  const services = await getPublicServices();
  return { termix: services.length ? services[0] : null };
};
