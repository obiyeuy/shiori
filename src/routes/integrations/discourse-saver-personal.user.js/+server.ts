import { isTrustedOrigin, runtimeConfigFromEnv } from '$lib/server/config';
import { personalSiteUserscript } from '$lib/server/clippings/userscript';
import type { RequestHandler } from './$types';
// The userscript posts back to the entrance it was installed from (public HTTPS or Tailscale);
// unknown Hosts fall back to the canonical public origin.
export const GET: RequestHandler = ({ url }) => {
  const config = runtimeConfigFromEnv();
  const origin = isTrustedOrigin(config, url.origin) ? url.origin : config.publicSiteUrl;
  return new Response(personalSiteUserscript(origin), {
    headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' }
  });
};
