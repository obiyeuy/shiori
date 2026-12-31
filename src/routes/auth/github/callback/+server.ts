import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { authenticateGithub } from '$lib/server/auth/service.js';
import { sessionCookieOptions } from '$lib/server/auth/session.js';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
import { consumeOAuth, githubIdentity } from '$lib/server/auth/oauth.js';
import { allowLogin } from '$lib/server/auth/rate-limit.js';
export const GET: RequestHandler = async ({ url, cookies, getClientAddress }) => {
  const config = runtimeConfigFromEnv();
  if (!config.github) throw error(503, 'GitHub 登录尚未配置');
  if (!(await allowLogin(getClientAddress(), 'github-callback', 10, config.sessionSecret)))
    throw error(429, '请稍后重试');
  const state = url.searchParams.get('state') ?? '';
  const saved = cookies.get('oauth_state') ?? '';
  cookies.delete('oauth_state', { path: '/auth/github', secure: url.protocol === 'https:' });
  let next: string;
  try {
    const attempt = consumeOAuth(config, state, saved, url.origin);
    const id = await githubIdentity(config, url, state, attempt.verifier);
    const session = authenticateGithub(config, id);
    cookies.set(config.sessionCookieName, session.token, sessionCookieOptions(url, session.payload));
    next = attempt.next;
  } catch {
    throw error(401, 'GitHub 登录失败，请从登录页重新尝试');
  }
  throw redirect(303, next);
};
