import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireOwner } from '$lib/server/auth/require-owner.js';
import { reauthenticate } from '$lib/server/auth/service.js';
import { sessionCookieOptions } from '$lib/server/auth/session.js';
import { allowLogin } from '$lib/server/auth/rate-limit.js';
import { FormBodyTooLargeError, readBoundedForm, readFormText } from '$lib/server/auth/form.js';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
export const POST: RequestHandler = async (event) => {
  const owner = requireOwner(event);
  const config = runtimeConfigFromEnv();
  if (!(await allowLogin(event.getClientAddress(), 'reauthenticate', 10, config.sessionSecret)))
    throw error(429, '请稍后重试');
  let form: FormData;
  try {
    form = await readBoundedForm(event.request);
  } catch (e) {
    if (e instanceof FormBodyTooLargeError) throw error(413, '重新认证请求超过 8 KiB');
    throw error(400, '表单数据无效');
  }
  try {
    const session = await reauthenticate(config, owner, readFormText(form, 'password'));
    event.cookies.set(config.sessionCookieName, session.token, sessionCookieOptions(event.url, session.payload));
  } catch {
    throw error(401, '重新认证失败');
  }
  return json({ ok: true });
};
