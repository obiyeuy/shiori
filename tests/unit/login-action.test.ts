import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({
  allowLogin: vi.fn(),
  authenticatePassword: vi.fn(),
  getDb: vi.fn(),
  runtimeConfigFromEnv: vi.fn()
}));
vi.mock('$lib/server/auth/rate-limit.js', () => ({ allowLogin: dependencies.allowLogin }));
vi.mock('$lib/server/auth/service.js', async () => ({
  ...(await import('../../src/lib/server/auth/service')),
  authenticatePassword: dependencies.authenticatePassword
}));
vi.mock('$lib/server/db/client.js', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/config.js', () => ({ runtimeConfigFromEnv: dependencies.runtimeConfigFromEnv }));
vi.mock('$lib/server/auth/csrf.js', () => import('../../src/lib/server/auth/csrf'));

import { AuthenticationError } from '../../src/lib/server/auth/service';
import { actions } from '../../src/routes/login/+page.server';

const database = {};
const config = {
  databaseUrl: 'postgres://test.invalid/test',
  databaseSsl: false,
  sessionSecret: 'test-secret-for-login-action-fixture',
  sessionCookieName: 'test_session',
  mediaRoot: '.local/test-media',
  backupStatusRoot: '.local/test-backup',
  publicSiteUrl: 'https://site.example',
  trustedOrigins: ['https://site.example'],
  nodeEnv: 'test' as const
};

function submitLogin(next?: string, request?: Request) {
  const cookieSet = vi.fn();
  const url = new URL('https://site.example/login');
  if (next !== undefined) url.searchParams.set('next', next);
  const event = {
    request:
      request ?? new Request(url, { method: 'POST', body: new URLSearchParams({ password: 'fixture-password' }) }),
    cookies: { set: cookieSet },
    url,
    getClientAddress: () => '192.0.2.1'
  } as unknown as Parameters<NonNullable<typeof actions.default>>[0];
  return { result: actions.default!(event), cookieSet };
}

beforeEach(() => {
  vi.resetAllMocks();
  dependencies.getDb.mockReturnValue(database);
  dependencies.runtimeConfigFromEnv.mockReturnValue(config);
  dependencies.allowLogin.mockResolvedValue(true);
  dependencies.authenticatePassword.mockResolvedValue({ sessionId: 'fixture-session', token: 'fixture-token' });
});

function streamedLogin(chunks: string[], headers: Record<string, string> = {}) {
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
  return { request: new Request('https://site.example/login', init), cancelled: () => cancelled };
}

describe('login form body boundary', () => {
  it.each([{}, { 'content-length': '1' }, { 'content-length': 'not-a-number' }] as Record<string, string>[])(
    'rejects and cancels an oversized stream despite declared length %j',
    async (headers) => {
      const body = streamedLogin(['password=', 'x'.repeat(8192), '&ignored=tail'], headers);
      const { result, cookieSet } = submitLogin(undefined, body.request);
      await expect(result).resolves.toMatchObject({ status: 413, data: { message: expect.any(String) } });
      expect(body.cancelled()).toBe(true);
      expect(dependencies.authenticatePassword).not.toHaveBeenCalled();
      expect(cookieSet).not.toHaveBeenCalled();
    }
  );

  it('counts UTF-8 bytes rather than characters before decoding the form', async () => {
    const { result } = submitLogin(undefined, streamedLogin(['password=', '中'.repeat(3000), '&ignored=tail']).request);
    await expect(result).resolves.toMatchObject({ status: 413, data: { message: expect.any(String) } });
    expect(dependencies.authenticatePassword).not.toHaveBeenCalled();
  });

  it('accepts an 8 KiB form without changing the safe login redirect', async () => {
    const prefix = 'password=fixture-password&padding=';
    const { result } = submitLogin(
      '/workspace/content',
      streamedLogin([prefix, 'x'.repeat(8192 - prefix.length)]).request
    );
    await expect(result).rejects.toMatchObject({ status: 303, location: '/workspace/content' });
    expect(dependencies.authenticatePassword).toHaveBeenCalledWith(database, 'fixture-password');
  });

  it('reports malformed multipart input as a recoverable form error', async () => {
    const request = new Request('https://site.example/login', {
      method: 'POST',
      headers: { 'content-type': 'multipart/form-data' },
      body: 'missing boundary'
    });
    const { result, cookieSet } = submitLogin(undefined, request);
    await expect(result).resolves.toMatchObject({ status: 400, data: { message: expect.any(String) } });
    expect(dependencies.authenticatePassword).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe('password login action failures and redirects', () => {
  it('returns a recoverable 503 without authenticating when the rate limiter fails', async () => {
    dependencies.allowLogin.mockRejectedValue(new Error('private database connection detail'));
    const { result, cookieSet } = submitLogin();
    await expect(result).resolves.toMatchObject({ status: 503, data: { message: '登录服务暂不可用，请稍后重试。' } });
    expect(dependencies.authenticatePassword).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('keeps exhausted login attempts at 429 without authenticating', async () => {
    dependencies.allowLogin.mockResolvedValue(false);
    const { result, cookieSet } = submitLogin();
    await expect(result).resolves.toMatchObject({ status: 429, data: { message: '尝试过于频繁，请稍后重试。' } });
    expect(dependencies.allowLogin).toHaveBeenCalledWith(database, '192.0.2.1', 'owner', 10, config.sessionSecret);
    expect(dependencies.authenticatePassword).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('keeps invalid credentials at 401 without setting a session cookie', async () => {
    dependencies.authenticatePassword.mockRejectedValue(new AuthenticationError('invalid credentials'));
    const { result, cookieSet } = submitLogin();
    await expect(result).resolves.toMatchObject({ status: 401, data: { message: '账号或密码错误。' } });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it('keeps authentication outages at 503 without exposing their details', async () => {
    dependencies.authenticatePassword.mockRejectedValue(new Error('private authentication database detail'));
    const { result, cookieSet } = submitLogin();
    await expect(result).resolves.toMatchObject({ status: 503, data: { message: '登录服务暂不可用，请稍后重试。' } });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it.each([
    { next: '/workspace/content?type=article#recent', destination: '/workspace/content?type=article#recent' },
    { next: 'https://other.example/steal', destination: '/workspace' },
    { next: '//other.example/steal', destination: '/workspace' },
    { next: undefined, destination: '/workspace' }
  ])('preserves the safe 303 redirect for next=$next', async ({ next, destination }) => {
    const { result, cookieSet } = submitLogin(next);
    await expect(result).rejects.toMatchObject({ status: 303, location: destination });
    expect(dependencies.authenticatePassword).toHaveBeenCalledWith(database, 'fixture-password');
    expect(cookieSet).toHaveBeenCalledExactlyOnceWith('test_session', 'fixture-token', {
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      maxAge: 604800
    });
  });
});
