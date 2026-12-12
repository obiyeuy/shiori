import { timingSafeEqual } from 'node:crypto';
import * as oauth from 'oauth4webapi';
import { createSessionToken } from './session.js';
import { isPrivateOrigin, type RuntimeConfig } from '../config.js';
import { readSignedCookie, signCookie } from './signed-cookie.js';
import { safeReturnPath } from './csrf.js';
import { z } from 'zod';
const server = {
  issuer: 'https://github.com',
  authorization_endpoint: 'https://github.com/login/oauth/authorize',
  token_endpoint: 'https://github.com/login/oauth/access_token'
};
const attemptSchema = z
  .object({
    state: z.string().regex(/^[a-f0-9]{64}$/),
    verifier: z.string().min(43).max(128),
    origin: z.string(),
    next: z.string(),
    iat: z.number().int().nonnegative()
  })
  .strict();
export async function beginOAuth(config: RuntimeConfig, origin: string, next: string | null = null) {
  if (!isPrivateOrigin(config, origin)) throw new Error('invalid OAuth origin');
  const state = createSessionToken();
  const verifier = oauth.generateRandomCodeVerifier();
  const cookie = signCookie(
    { state, verifier, origin, next: safeReturnPath(next), iat: Date.now() },
    config.sessionSecret,
    'oauth'
  );
  return { state, cookie, challenge: await oauth.calculatePKCECodeChallenge(verifier) };
}
export function consumeOAuth(config: RuntimeConfig, state: string, cookie: string, origin: string, now = Date.now()) {
  const parsed = attemptSchema.safeParse(readSignedCookie(cookie, config.sessionSecret, 'oauth'));
  if (!parsed.success || !/^[a-f0-9]{64}$/.test(state)) throw new Error('invalid OAuth state');
  const attempt = parsed.data;
  if (
    !isPrivateOrigin(config, origin) ||
    attempt.origin !== origin ||
    now < attempt.iat ||
    now - attempt.iat >= 600_000 ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(attempt.state))
  )
    throw new Error('invalid or expired OAuth state');
  return { verifier: attempt.verifier, next: safeReturnPath(attempt.next) };
}
function redirectUri(config: RuntimeConfig, origin: string): string {
  if (!isPrivateOrigin(config, origin)) throw new Error('invalid OAuth origin');
  return origin + '/auth/github/callback';
}
export function githubAuthorization(config: RuntimeConfig, state: string, challenge: string, origin: string): string {
  if (!config.github) throw new Error('OAuth not configured');
  const url = new URL(server.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: config.github.clientId,
    redirect_uri: redirectUri(config, origin),
    scope: 'read:user',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256'
  }).toString();
  return url.href;
}
export async function githubIdentity(
  config: RuntimeConfig,
  callback: URL,
  state: string,
  verifier: string,
  transport: typeof fetch = fetch
): Promise<string> {
  if (!config.github) throw new Error('OAuth not configured');
  redirectUri(config, callback.origin);
  const client = { client_id: config.github.clientId };
  const params = oauth.validateAuthResponse(server, client, callback, state);
  const response = await oauth.authorizationCodeGrantRequest(
    server,
    client,
    oauth.ClientSecretPost(config.github.clientSecret),
    params,
    redirectUri(config, callback.origin),
    verifier,
    {
      [oauth.customFetch]: (url, options) =>
        transport(url, {
          ...options,
          signal: AbortSignal.timeout(10000),
          headers: { ...Object.fromEntries(new Headers(options?.headers)), accept: 'application/json' }
        })
    }
  );
  const token = await oauth.processAuthorizationCodeResponse(server, client, response);
  const identity = await transport('https://api.github.com/user', {
    headers: {
      authorization: `Bearer ${token.access_token}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'personal-site'
    },
    signal: AbortSignal.timeout(10000),
    redirect: 'error'
  });
  if (!identity.ok) throw new Error('GitHub identity lookup failed');
  const body = (await identity.json()) as { id?: unknown };
  if (typeof body.id !== 'number' || !Number.isSafeInteger(body.id) || body.id <= 0)
    throw new Error('invalid GitHub numeric identity');
  return String(body.id);
}
