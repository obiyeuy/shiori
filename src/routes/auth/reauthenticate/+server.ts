import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireOwner } from '$lib/server/auth/require-owner.js';
import { reauthenticate } from '$lib/server/auth/service.js';
import { sessionCookieOptions } from '$lib/server/auth/session.js';
import { allowLogin } from '$lib/server/auth/rate-limit.js';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
export const POST: RequestHandler = async (event) => {
  const owner = requireOwner(event);
  const config = runtimeConfigFromEnv();
  if (!(await allowLogin(event.getClientAddress(), 'reauthenticate', 10, config.sessionSecret)))
    throw error(429, '请稍后重试');
  const form = await event.request.formData();
  try {
    const session = await reauthenticate(config, owner, String(form.get('password') ?? ''));
    event.cookies.set(config.sessionCookieName, session.token, sessionCookieOptions(event.url, session.payload));
  } catch {
    throw error(401, '重新认证失败');
  }
  return json({ ok: true });
};
