import type { Handle } from '@sveltejs/kit';
import { isPrivateOrigin, runtimeConfigFromEnv } from './lib/server/config.js';
import { resolveSession } from './lib/server/auth/service.js';
import { allowFraming } from './lib/server/frame-ancestors.js';
import { verifyCsrf, signSession, sessionCookieOptions } from './lib/server/auth/session.js';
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
const SESSION_RENEW_MS = 5 * 60 * 1000;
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
export const handle: Handle = async ({ event, resolve }) => {
  // CSS stays discoverable in HTML. Eager module hints otherwise occupy all HTTP/1.1 connections
  // before the browser can discover the Hero and visible covers. Hydration imports still split by route.
  const render: typeof resolve = (event) => resolve(event, { preload: () => false });
  const https = event.url.protocol === 'https:';
  let path: string;
  try {
    path = decodeURIComponent(event.url.pathname);
  } catch {
    return applyHeaders(new Response('无效路径', { status: 400 }), privateHeaders, https);
  }
  const clippingReader = /^\/clippings(?:\/|$)/.test(path);
  const clippingAsset = /^\/clippings-assets(?:\/|$)/.test(path);
  const routePath = event.route.id?.replace(/\/\([^/]+\)/g, '') ?? '';
  const privatePath =
    /^\/(workspace|clippings|clippings-assets)(\/|$)/.test(routePath) ||
    clippingReader ||
    clippingAsset ||
    /^\/(workspace|preview|media\/private)(\/|$)/.test(path);
  const authPath = [path, routePath].some((value) => /^\/(login|logout|auth)(\/|$)/.test(value));
  event.locals.owner = null;
  const config = runtimeConfigFromEnv();
  const privateOrigin = isPrivateOrigin(config, event.url.origin);
  // The proxy must overwrite forwarding headers. Reject conflicting authorities before reading cookies.
  const authorityMatches = ['host', 'x-forwarded-host'].every((name) => {
    const value = event.request.headers.get(name);
    if (value === null) return true;
    try {
      return new URL(`${event.url.protocol}//${value}`).host === event.url.host && !/[\s,/@?#\\]/.test(value);
    } catch {
      return false;
    }
  });
  if ((privatePath || authPath) && !authorityMatches)
    return applyHeaders(new Response('Not Found', { status: 404 }), privateHeaders, https);
  if ((privatePath || authPath) && !privateOrigin)
    return applyHeaders(new Response('Not Found', { status: 404 }), privateHeaders, https);
  if (!privateOrigin)
    return allowFraming(applyHeaders(await render(event), sharedHeaders, https), config.frameAncestors);
  if (
    (privatePath || authPath) &&
    !['GET', 'HEAD', 'OPTIONS'].includes(event.request.method) &&
    !verifyCsrf(event.request.headers.get('origin'), event.url.origin)
  ) {
    return applyHeaders(new Response('请求来源无效', { status: 403 }), privateHeaders, https);
  }
  let sessionCookieMutated = false;
  const token = authorityMatches ? event.cookies.get(config.sessionCookieName) : undefined;
  if (token) {
    event.locals.owner = resolveSession(config, token);
    // Renew at most every few minutes so a slow in-flight response cannot resurrect a cookie
    // that a later logout or re-authentication has already replaced.
    if (event.locals.owner && Date.now() - event.locals.owner.session.lastSeen >= SESSION_RENEW_MS) {
      const now = Date.now();
      const payload = { ...event.locals.owner.session, lastSeen: now };
      event.cookies.set(
        config.sessionCookieName,
        signSession(payload, config.sessionSecret),
        sessionCookieOptions(event.url, payload, now)
      );
      event.locals.owner.session = payload;
      sessionCookieMutated = true;
    } else if (!event.locals.owner) {
      event.cookies.delete(config.sessionCookieName, { path: '/', secure: https });
      sessionCookieMutated = true;
    }
  }
  if (privatePath && !event.locals.owner) {
    if (event.request.method === 'GET' && (path.startsWith('/workspace') || clippingReader)) {
      return applyHeaders(
        new Response(null, {
          status: 303,
          headers: {
            location: `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`
          }
        }),
        privateHeaders,
        https
      );
    }
    return applyHeaders(new Response('请先登录', { status: 401 }), privateHeaders, https);
  }
  if (!privatePath && !authPath) {
    const response = await render(event);
    const mutatedCookie = sessionCookieMutated || response.headers.has('set-cookie');
    const secured = applyHeaders(response, mutatedCookie ? privateHeaders : sharedHeaders, https);
    return event.locals.owner || mutatedCookie ? secured : allowFraming(secured, config.frameAncestors);
  }
  // Includes route-level redirects/errors; setHeaders alone does not cover early failures.
  return applyHeaders(await render(event), privateHeaders, https);
};
