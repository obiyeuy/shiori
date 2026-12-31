import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Handle } from '@sveltejs/kit';
import { fileContentFixture } from '../helpers/file-content';
import { handle } from '../../src/hooks.server';
import { load } from '../../src/routes/workspace/operations/+page.server';
import { newSession } from '../../src/lib/server/auth/session';

const secret = randomUUID();
afterEach(() => vi.unstubAllEnvs());
async function healthSite() {
  const fixture = await fileContentFixture();
  await fixture.document(
    'articles/health/index.md',
    { title: '只读体检', draft: false },
    '![缺图](assets/missing.png) [缺页](/notes/missing)'
  );
  for (const [key, value] of Object.entries({
    SESSION_SECRET: secret,
    PUBLIC_SITE_URL: 'https://public.test',
    PRIVATE_SITE_ORIGINS: 'https://private.test',
    NODE_ENV: 'test',
    OWNER_PASSWORD_DIGEST: '$argon2id$fixture',
    CONTENT_ROOT: fixture.root,
    BACKUP_STATUS_ROOT: fixture.root + '/status'
  }))
    vi.stubEnv(key, value);
  const token = newSession(secret).token;
  async function request(
    origin: string,
    authenticated: boolean | 'invalid',
    method = 'GET',
    path = '/workspace/operations/__data.json',
    headers: HeadersInit = {}
  ) {
    const url = new URL(path, origin);
    const event = {
      url,
      route: { id: '/workspace/operations' },
      request: new Request(url, { method, headers }),
      locals: { owner: null },
      cookies: {
        get: () => (authenticated === 'invalid' ? 'invalid' : authenticated ? token : undefined),
        set: vi.fn(),
        delete: vi.fn()
      }
    } as unknown as Parameters<Handle>[0]['event'];
    return handle({ event, resolve: async () => Response.json(await load(event as Parameters<typeof load>[0])) });
  }
  return { fixture, request };
}

it('serves real health diagnostics only through the authenticated private workspace and never caches them publicly', async () => {
  const { fixture, request } = await healthSite();
  for (const authenticated of [false, true])
    for (const path of ['/workspace/operations', '/workspace/operations/__data.json']) {
      const publicResponse = await request('https://public.test', authenticated, 'GET', path);
      expect(publicResponse.status).toBe(404);
      expect(publicResponse.headers.get('cache-control')).toBe('private, no-store');
      expect(await publicResponse.text()).toBe('Not Found');
    }
  for (const authenticated of [false, 'invalid'] as const) {
    const anonymous = await request('https://private.test', authenticated);
    expect(anonymous.status).toBe(303);
    expect(anonymous.headers.get('cache-control')).toBe('private, no-store');
  }
  const before = await readdir(fixture.root, { recursive: true });
  const source = await readFile(resolve(fixture.root, 'articles/health/index.md'));
  const response = await request('https://private.test', true);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const text = await response.text();
  expect(text).not.toContain(fixture.root);
  expect(text).not.toContain(secret);
  expect(JSON.parse(text).contentHealth.counts).toMatchObject({ brokenImages: 1, brokenLinks: 1 });
  expect(await readdir(fixture.root, { recursive: true })).toEqual(before);
  expect(await readFile(resolve(fixture.root, 'articles/health/index.md'))).toEqual(source);
});

it('rejects a private diagnostic cross-origin mutation before reading content', async () => {
  const { request } = await healthSite();
  const response = await request('https://private.test', true, 'POST');
  expect(response.status).toBe(403);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});

it('rejects unknown entrances, conflicting authorities and anonymous non-navigation requests', async () => {
  const { request } = await healthSite();
  for (const [origin, headers] of [
    ['https://unknown.test', {}],
    ['https://private.test', { host: 'public.test' }],
    ['https://private.test', { 'x-forwarded-host': 'public.test' }]
  ] as const) {
    const response = await request(origin, true, 'GET', undefined, headers);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('Not Found');
  }
  const head = await request('https://private.test', false, 'HEAD');
  expect(head.status).toBe(401);
  expect(head.headers.get('cache-control')).toBe('private, no-store');
});
