import { runtimeConfigFromEnv } from '$lib/server/config';
import { personalSiteUserscript } from '$lib/server/clippings/userscript';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = () =>
  new Response(personalSiteUserscript(runtimeConfigFromEnv().publicSiteUrl), {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' }
  });
