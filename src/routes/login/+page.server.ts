import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { authenticatePassword, AuthenticationError } from '$lib/server/auth/service.js';
import { getDb } from '$lib/server/db/client.js';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
import { safeReturnPath } from '$lib/server/auth/csrf.js';
import { allowLogin } from '$lib/server/auth/rate-limit.js';
import { readThemeStudio } from '../../lib/server/workspace/themes.js';
const maxLoginBodyBytes = 8 * 1024;
class LoginBodyTooLargeError extends Error {}
async function readLoginForm(request: Request): Promise<FormData> {
  const declared = request.headers.get('content-length')?.trim();
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxLoginBodyBytes) {
    await request.body?.cancel().catch(() => undefined);
    throw new LoginBodyTooLargeError();
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (reader)
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxLoginBodyBytes) {
          await reader.cancel().catch(() => undefined);
          throw new LoginBodyTooLargeError();
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  return new Response(Buffer.concat(chunks), {
    headers: { 'content-type': request.headers.get('content-type') ?? '' }
  }).formData();
}
export const load: PageServerLoad = async () => {
  let themePack = null;
  let siteName = '个人综合站';
  try {
    const db = getDb();
    const [studio, identityRow] = await Promise.all([
      readThemeStudio(db),
      db
        .query("SELECT value->>'siteName' AS site_name FROM site_settings WHERE key='identity'")
        .then((res) => res.rows[0])
        .catch(() => null)
    ]);
    themePack = studio.activeWorkspacePack;
    if (typeof identityRow?.site_name === 'string' && identityRow.site_name.trim()) {
      siteName = identityRow.site_name;
    }
  } catch {
    /* fall back to default theme pack */
  }
  return {
    githubEnabled: Boolean(runtimeConfigFromEnv().github),
    siteName,
    themePack
  };
};
export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const config = runtimeConfigFromEnv();
    const db = getDb();
    try {
      if (!(await allowLogin(db, getClientAddress(), 'owner', 10, config.sessionSecret)))
        return fail(429, { message: '尝试过于频繁，请稍后重试。' });
    } catch {
      return fail(503, { message: '登录服务暂不可用，请稍后重试。' });
    }
    let form: FormData;
    try {
      form = await readLoginForm(request);
    } catch (e) {
      return e instanceof LoginBodyTooLargeError
        ? fail(413, { message: '登录请求超过 8 KiB，请检查输入后重试。' })
        : fail(400, { message: '登录表单无效，请刷新后重试。' });
    }
    const password = String(form.get('password') ?? '');
    try {
      const session = await authenticatePassword(db, password);
      cookies.set(config.sessionCookieName, session.token, {
        path: '/',
        httpOnly: true,
        secure: config.publicSiteUrl.startsWith('https:'),
        sameSite: 'lax',
        maxAge: 604800
      });
    } catch (e) {
      if (e instanceof AuthenticationError) return fail(401, { message: '账号或密码错误。' });
      return fail(503, { message: '登录服务暂不可用，请稍后重试。' });
    }
    throw redirect(303, safeReturnPath(url.searchParams.get('next')));
  }
};
