import { afterEach, expect, it, vi } from 'vitest';
vi.mock('$lib/server/config.js', () => import('../../src/lib/server/config'));
vi.mock('$lib/server/auth/csrf.js', () => import('../../src/lib/server/auth/csrf'));
vi.mock('$lib/server/db/client.js', () => ({ getDb: () => ({}) }));
vi.mock('$lib/server/auth/rate-limit.js', () => ({ allowLogin: async () => true }));
vi.mock('$lib/server/auth/oauth.js', () => ({
  beginOAuth: vi.fn(async () => ({ state: 's', challenge: 'c' })),
  githubAuthorization: () => 'https://github.example/authorize'
}));
import { GET } from '../../src/routes/auth/github/+server';

afterEach(() => vi.unstubAllEnvs());

it('starts GitHub login on the canonical origin so the state cookie survives the callback', async () => {
  vi.stubEnv('DATABASE_URL', 'postgres://db/site');
  vi.stubEnv('SESSION_SECRET', 'github-login-origin-test-secret-at-least-32');
  vi.stubEnv('PUBLIC_SITE_URL', 'https://site.example:80');
  vi.stubEnv('EXTRA_SITE_ORIGINS', 'http://100.127.175.51:5180');
  vi.stubEnv('TAILSCALE_HTTP', 'true');
  vi.stubEnv('GITHUB_CLIENT_ID', 'id');
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'secret');
  vi.stubEnv('GITHUB_OWNER_ID', '1');
  const cookies = { set: vi.fn() };
  const event = {
    url: new URL('http://100.127.175.51:5180/auth/github?next=%2Fworkspace'),
    cookies,
    getClientAddress: () => '100.100.1.1'
  } as unknown as Parameters<typeof GET>[0];
  await expect(GET(event)).rejects.toMatchObject({
    status: 303,
    location: 'https://site.example:80/auth/github?next=%2Fworkspace'
  });
  expect(cookies.set).not.toHaveBeenCalled();
});
