import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  allowLogin: vi.fn(),
  reauthenticate: vi.fn(),
  runtimeConfigFromEnv: vi.fn(),
  consumeOAuth: vi.fn(),
  githubIdentity: vi.fn(),
  authenticateGithub: vi.fn()
}));

vi.mock('$lib/server/auth/rate-limit.js', () => ({ allowLogin: mocks.allowLogin }));
vi.mock('$lib/server/auth/service.js', () => ({
  reauthenticate: mocks.reauthenticate,
  authenticateGithub: mocks.authenticateGithub
}));
vi.mock('$lib/server/config.js', () => ({ runtimeConfigFromEnv: mocks.runtimeConfigFromEnv }));
vi.mock('$lib/server/auth/oauth.js', () => ({
  consumeOAuth: mocks.consumeOAuth,
  githubIdentity: mocks.githubIdentity
}));
vi.mock('$lib/server/auth/require-owner.js', () => import('../../src/lib/server/auth/require-owner'));
vi.mock('$lib/server/auth/session.js', () => import('../../src/lib/server/auth/session'));

import { POST as reauthPost } from '../../src/routes/auth/reauthenticate/+server';
import { GET as githubCallbackGet } from '../../src/routes/auth/github/callback/+server';

const config = {
  sessionSecret: 'auth-routes-hardening-secret-at-least-32',
  sessionCookieName: 'test_session',
  publicSiteUrl: 'https://private.example',
  privateSiteOrigins: ['https://private.example'],
  trustedOrigins: ['https://private.example'],
  frameAncestors: [],
  backupStatusRoot: '.local/test-backup',
  contentRoot: './site-content',
  nodeEnv: 'test' as const,
  github: { clientId: 'cid', clientSecret: 'csec', ownerId: '42' }
};

function streamedPost(chunks: string[], headers: Record<string, string> = {}) {
  let index = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index < chunks.length) controller.enqueue(new TextEncoder().encode(chunks[index++]));
      else controller.close();
    },
    cancel() {
      cancelled = true;
    }
  });
  const init: RequestInit & { duplex: 'half' } = {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body,
    duplex: 'half'
  };
  return { request: new Request('https://private.example/auth/reauthenticate', init), cancelled: () => cancelled };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runtimeConfigFromEnv.mockReturnValue(config);
  mocks.allowLogin.mockResolvedValue(true);
});

describe('reauthenticate endpoint body boundaries', () => {
  const owner = {
    userId: 'owner',
    sessionId: '00000000-0000-4000-8000-000000000001',
    reauthenticatedAt: new Date(),
    session: {
      iat: Date.now(),
      lastSeen: Date.now(),
      reauthAt: Date.now(),
      sid: '00000000-0000-4000-8000-000000000001'
    }
  };

  it('rejects and cancels oversized reauthenticate payloads with 413', async () => {
    const body = streamedPost(['password=', 'x'.repeat(8192), '&tail=1']);
    const event = {
      locals: { owner },
      request: body.request,
      url: new URL('https://private.example/auth/reauthenticate'),
      cookies: { set: vi.fn() },
      getClientAddress: () => '192.0.2.5'
    } as unknown as Parameters<typeof reauthPost>[0];
    await expect(reauthPost(event)).rejects.toMatchObject({ status: 413 });
    expect(body.cancelled()).toBe(true);
    expect(mocks.reauthenticate).not.toHaveBeenCalled();
  });

  it('returns 400 for malformed form content-type instead of crashing with 500', async () => {
    const request = new Request('https://private.example/auth/reauthenticate', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data' },
      body: 'broken boundary'
    });
    const event = {
      locals: { owner },
      request,
      url: new URL('https://private.example/auth/reauthenticate'),
      cookies: { set: vi.fn() },
      getClientAddress: () => '192.0.2.5'
    } as unknown as Parameters<typeof reauthPost>[0];
    await expect(reauthPost(event)).rejects.toMatchObject({ status: 400 });
    expect(mocks.reauthenticate).not.toHaveBeenCalled();
  });
});

describe('GitHub OAuth callback rate limit', () => {
  it('blocks excessive callback replays with 429 before exchanging tokens with GitHub', async () => {
    mocks.allowLogin.mockResolvedValue(false);
    const cookies = { get: vi.fn(() => 'signed-cookie'), delete: vi.fn(), set: vi.fn() };
    const event = {
      url: new URL('https://private.example/auth/github/callback?state=abc&code=123'),
      cookies,
      getClientAddress: () => '192.0.2.9'
    } as unknown as Parameters<typeof githubCallbackGet>[0];
    await expect(githubCallbackGet(event)).rejects.toMatchObject({ status: 429 });
    expect(mocks.allowLogin).toHaveBeenCalledWith('192.0.2.9', 'github-callback', 10, config.sessionSecret);
    expect(mocks.consumeOAuth).not.toHaveBeenCalled();
    expect(mocks.githubIdentity).not.toHaveBeenCalled();
  });
});
