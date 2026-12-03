import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner, authenticatePassword, resolveSession } from '../../src/lib/server/auth/service.js';
import { createImportToken } from '../../src/lib/server/clippings/auth.js';
import { testDatabaseEnvironment } from '../../scripts/integration-database.mjs';

const db = await testDatabase();
let server: ChildProcess, origin: string, cookie: string, token: string;
beforeAll(async () => {
  if (!process.env.CLIPPING_BUILD_ROOT)
    throw new Error('CLIPPING_BUILD_ROOT must point at the verified adapter-node build');
  const password = randomUUID() + '-http-test';
  await initializeOwner(db, { password });
  const auth = await authenticatePassword(db, password);
  const owner = (await resolveSession(db, auth.token))!;
  token = (await createImportToken(db, owner, '隔离 HTTP 验收')).token;
  cookie = `personal_site_session=${auth.token}`;
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const port = address.port;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  origin = `http://127.0.0.1:${port}`;
  const schema = (await db.query('SELECT current_schema() schema')).rows[0].schema;
  server = spawn(process.execPath, [resolve(process.env.CLIPPING_BUILD_ROOT, 'index.js')], {
    stdio: 'ignore',
    env: {
      ...testDatabaseEnvironment(),
      PGOPTIONS: `-c search_path=${schema}`,
      SESSION_SECRET: 'clipping-http-smoke-secret-32-characters',
      PUBLIC_SITE_URL: origin,
      ORIGIN: origin,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      BODY_SIZE_LIMIT: '110M'
    }
  });
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(origin + '/')).ok) return;
    } catch {
      /* wait for startup */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Isolated built application did not start');
}, 20000);
afterAll(async () => {
  server?.kill('SIGTERM');
  await db.end();
});
describe('built clipping HTTP boundary', () => {
  it('serves the userscript and protects the collection and pairing pages', async () => {
    const script = await fetch(origin + '/integrations/discourse-saver-personal.user.js');
    expect(script.status).toBe(200);
    const text = await script.text();
    expect(text).toContain('Discourse Saver · 个人站收藏版');
    expect(text).toContain(origin);
    const anonymous = await fetch(origin + '/workspace/clippings', { redirect: 'manual' });
    expect(anonymous.status).toBe(303);
    expect(anonymous.headers.get('cache-control')).toContain('no-store');
    for (const path of ['/workspace/clippings', '/workspace/clippings/connector', '/clippings']) {
      const response = await fetch(origin + path, { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(await response.text()).not.toContain(token);
    }
  });
  it('accepts a paired userscript JSON request without weakening workspace CSRF', async () => {
    const unauth = await fetch(origin + '/api/clippings/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"action":"ping"}'
    });
    expect(unauth.status).toBe(401);
    const headers = {
      'content-type': 'application/json',
      authorization: 'Bearer ' + token,
      origin: 'https://linux.do'
    };
    const ping = await fetch(origin + '/api/clippings/import', { method: 'POST', headers, body: '{"action":"ping"}' });
    expect(ping.status).toBe(200);
    const invalidImage = await fetch(
      origin + '/api/clippings/import?source=https%3A%2F%2Fcdn.example%2Fa.png&name=a.png',
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + token,
          origin: 'https://linux.do',
          'content-type': 'application/octet-stream'
        },
        body: 'invalid-image-bytes'
      }
    );
    expect(invalidImage.status).toBe(400);
    expect((await invalidImage.json()).error).toContain('实际类型');
    const payload = {
      format: 1,
      url: 'https://linux.do/t/topic/3091331/8',
      title: '实际 HTTP 导入的帖子',
      author: 'author',
      mode: 'selected',
      selection: [8],
      totalPosts: 8,
      fetchedAt: new Date().toISOString(),
      warnings: [],
      incomplete: false,
      posts: [
        { number: 1, author: 'author', html: '<p>主楼上下文</p>', url: 'https://linux.do/t/topic/3091331/1' },
        { number: 8, author: 'reply', html: '<p>指定回复 HTTP 验收正文</p>', url: 'https://linux.do/t/topic/3091331/8' }
      ]
    };
    const imported = await fetch(origin + '/api/clippings/import', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    expect(imported.status).toBe(200);
    const result = await imported.json();
    expect(result.posts).toBe(2);
    expect(result.href).toMatch(/^\/clippings\//);
    const privateReader = await fetch(origin + result.href, { redirect: 'manual' });
    expect(privateReader.status).toBe(303);
    expect(privateReader.headers.get('location')).toContain('/login?next=');
    expect(privateReader.headers.get('cache-control')).toContain('private, no-store');
    const privateData = await fetch(origin + result.href + '/__data.json', { redirect: 'manual' });
    expect(privateData.headers.get('cache-control')).toContain('private, no-store');
    const dataBody = await privateData.text();
    expect(dataBody).not.toContain('指定回复 HTTP 验收正文');
    if (privateData.status === 200) {
      const redirect = JSON.parse(dataBody);
      expect(redirect.type).toBe('redirect');
      expect(redirect.location).toContain('/login?next=');
    } else expect([303, 401]).toContain(privateData.status);
    const library = await fetch(origin + '/clippings', { headers: { cookie } });
    expect(await library.text()).toContain(result.href);
    const detail = await fetch(origin + result.href, { headers: { cookie } });
    expect(detail.status).toBe(200);
    const readingHtml = await detail.text();
    expect(readingHtml).toContain('指定回复 HTTP 验收正文');
    expect(readingHtml).toContain('原帖回复');
    expect(readingHtml).toContain('id="post-8"');
    expect(readingHtml).toContain('noindex, nofollow, noarchive');
    expect(readingHtml).not.toContain('giscus.app');
    expect(detail.headers.get('cache-control')).toContain('private, no-store');
    const forged = await fetch(origin + '/workspace/clippings?/add', {
      method: 'POST',
      headers: { cookie, origin: 'https://linux.do', 'content-type': 'application/x-www-form-urlencoded' },
      body: 'urls=https://example.com'
    });
    expect(forged.status).toBe(403);
    const exportResult = await fetch(origin + result.href.replace('/clippings/', '/workspace/clippings/') + '/export', {
      headers: { cookie }
    });
    expect(exportResult.status).toBe(200);
    expect(exportResult.headers.get('content-type')).toBe('application/zip');
  });
});
