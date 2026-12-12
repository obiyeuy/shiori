import { error, type Handle, type ServerInit } from '@sveltejs/kit';
import { runtimeConfigFromEnv } from './lib/server/config.js';
import { getDb } from './lib/server/db/client.js';
import { resolveSession } from './lib/server/auth/service.js';
import { verifyCsrf } from './lib/server/auth/session.js';
import { scheduleLoopForPool } from './lib/server/publish/schedule-loop.js';
// Page CSP (including frame-ancestors) comes from kit.csp in svelte.config.js.
// X-Frame-Options still covers non-HTML responses and older browsers.
const sharedHeaders = {
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};
// Only sent over HTTPS; the TLS proxy may set a stricter value.
const hsts = 'max-age=31536000';
function applyHeaders(response: Response, headers: Record<string, string>, https: boolean): Response {
  const secured = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) secured.headers.set(name, value);
  if (https && !secured.headers.has('strict-transport-security'))
    secured.headers.set('strict-transport-security', hsts);
  return secured;
}
const privateHeaders = {
  'cache-control': 'private, no-store',
  ...sharedHeaders
};
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
function localAliasRedirect(event: Parameters<Handle>[0]['event'], canonical: string): Response | null {
  if (!['GET', 'HEAD'].includes(event.request.method)) return null;
  const host = event.request.headers.get('host');
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) return null;
  let requested: URL, trusted: URL;
  try {
    trusted = new URL(canonical);
    requested = new URL(`${trusted.protocol}//${host}`);
  } catch {
    return null;
  }
  if (!localHosts.has(trusted.hostname) || requested.port !== trusted.port || requested.hostname === trusted.hostname)
    return null;
  return new Response(null, {
    status: 303,
    headers: { ...privateHeaders, location: `${canonical}${event.url.pathname}${event.url.search}` }
  });
}
// Run scheduled publishing inside the web process instead of a separate worker container.
export const init: ServerInit = () => {
  if (process.env.SCHEDULE_IN_PROCESS !== 'true') return;
  const loop = scheduleLoopForPool(getDb());
  process.once('SIGTERM', () => void loop.stop());
};
export const handle: Handle = async ({ event, resolve }) => {
  let path: string;
  try {
    path = event.route.id ?? decodeURI(event.url.pathname);
  } catch {
    throw error(400, '无效路径');
  }
  const clippingReader = /^\/clippings(?:\/|$)/.test(event.url.pathname);
  const privatePath = clippingReader || /^\/(workspace|preview|media\/private)(\/|$)/.test(path);
  const authPath = /^\/(login|logout|auth)(\/|$)/.test(path);
  event.locals.owner = null;
  if (!privatePath && !authPath) {
    return applyHeaders(await resolve(event), sharedHeaders, event.url.protocol === 'https:');
  }
  const config = runtimeConfigFromEnv();
  // With a separate admin origin (e.g. Tailscale), owner pages do not exist on the public entrance.
  if (config.adminSiteUrl !== config.publicSiteUrl && event.url.origin !== config.adminSiteUrl) {
    return new Response('Not Found', { status: 404, headers: privateHeaders });
  }
  const aliasRedirect = localAliasRedirect(event, config.adminSiteUrl);
  if (aliasRedirect) return aliasRedirect;
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(event.request.method) &&
    !verifyCsrf(event.request.headers.get('origin'), config.adminSiteUrl)
  ) {
    return new Response('请求来源无效', { status: 403, headers: privateHeaders });
  }
  const token = event.cookies.get(config.sessionCookieName);
  if (token) {
    try {
      event.locals.owner = await resolveSession(getDb(), token);
    } catch {
      return new Response('认证服务暂不可用', { status: 503, headers: privateHeaders });
    }
  }
  if (privatePath && !event.locals.owner) {
    if (event.request.method === 'GET' && (path.startsWith('/workspace') || clippingReader)) {
      return new Response(null, {
        status: 303,
        headers: {
          ...privateHeaders,
          location: `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`
        }
      });
    }
    return new Response('请先登录', { status: 401, headers: privateHeaders });
  }
  // Includes route-level redirects/errors; setHeaders alone does not cover early failures.
  return applyHeaders(await resolve(event), privateHeaders, event.url.protocol === 'https:');
};
