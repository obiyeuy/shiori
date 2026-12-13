import { expect, it } from 'vitest';
import { beginOAuth, consumeOAuth, githubAuthorization } from '../../src/lib/server/auth/oauth.js';
import { parseRuntimeConfig } from '../../src/lib/server/config.js';
import { signCookie } from '../../src/lib/server/auth/signed-cookie.js';
const origin = 'https://private.example';
const config = parseRuntimeConfig({
  SESSION_SECRET: 'state-test-secret-at-least-thirty-two-characters',
  PUBLIC_SITE_URL: 'https://public.example',
  PRIVATE_SITE_ORIGINS: origin,
  GITHUB_CLIENT_ID: 'client',
  GITHUB_CLIENT_SECRET: 'secret',
  GITHUB_OWNER_ID: '123'
});
it('binds the short-lived signed state cookie to its private origin and safe return path', async () => {
  const attempt = await beginOAuth(config, origin, '/clippings/saved');
  const state = consumeOAuth(config, attempt.state, attempt.cookie, origin);
  expect(state.next).toBe('/clippings/saved');
  expect(state.verifier.length).toBeGreaterThanOrEqual(43);
  expect(
    new URL(githubAuthorization(config, attempt.state, attempt.challenge, origin)).searchParams.get('redirect_uri')
  ).toBe(origin + '/auth/github/callback');
  for (const cookie of ['', attempt.cookie + 'x'])
    expect(() => consumeOAuth(config, attempt.state, cookie, origin)).toThrow();
  expect(() => consumeOAuth(config, '0'.repeat(64), attempt.cookie, origin)).toThrow();
  expect(() => consumeOAuth(config, attempt.state, attempt.cookie, 'https://public.example')).toThrow();
  expect(() =>
    consumeOAuth({ ...config, sessionSecret: config.sessionSecret + 'rotated' }, attempt.state, attempt.cookie, origin)
  ).toThrow();
});
it('rejects expired and future state and refuses public redirect origins', async () => {
  const payload = { iat: 1000, state: 'a'.repeat(64), verifier: 'v'.repeat(43), origin, next: '//evil.example' };
  const cookie = signCookie(payload, config.sessionSecret, 'oauth');
  expect(consumeOAuth(config, payload.state, cookie, origin, 1000).next).toBe('/workspace');
  expect(() => consumeOAuth(config, payload.state, cookie, origin, 601000)).toThrow();
  expect(() => consumeOAuth(config, payload.state, cookie, origin, 999)).toThrow();
  await expect(beginOAuth(config, 'https://public.example')).rejects.toThrow();
  expect(() => githubAuthorization(config, payload.state, 'challenge', 'https://public.example')).toThrow();
});
