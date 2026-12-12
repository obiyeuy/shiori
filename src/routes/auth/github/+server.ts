import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { beginOAuth, githubAuthorization } from '$lib/server/auth/oauth.js';
import { runtimeConfigFromEnv } from '$lib/server/config.js';
import { allowLogin } from '$lib/server/auth/rate-limit.js';
export const GET: RequestHandler = async ({ cookies, url, getClientAddress }) => {
  const config = runtimeConfigFromEnv();
  if (!config.github) throw error(503, 'GitHub 登录尚未配置');
  if (!(await allowLogin(getClientAddress(), 'github', 10, config.sessionSecret))) throw error(429, '请稍后重试');
  const attempt = await beginOAuth(config, url.origin, url.searchParams.get('next'));
  const options = {
    path: '/auth/github',
    httpOnly: true,
    secure: url.protocol === 'https:',
    sameSite: 'lax' as const,
    maxAge: 600
  };
  cookies.set('oauth_state', attempt.cookie, options);
  throw redirect(303, githubAuthorization(config, attempt.state, attempt.challenge, url.origin));
};
