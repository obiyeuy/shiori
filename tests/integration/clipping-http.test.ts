import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { testDatabase } from '../helpers/database.js';
import { fileContentFixture } from '../helpers/file-content.js';
import { initializeOwner, authenticatePassword } from '../../src/lib/server/auth/service.js';
import { testDatabaseEnvironment } from '../../scripts/integration-database.mjs';

const db = await testDatabase();
let server: ChildProcess | undefined, origin: string, cookie: string;
let fixture: Awaited<ReturnType<typeof fileContentFixture>>;
beforeAll(async () => {
  if (!process.env.CLIPPING_BUILD_ROOT)
    throw new Error('CLIPPING_BUILD_ROOT must point at the verified adapter-node build');
  fixture = await fileContentFixture();
  await fixture.document(
    'clippings/http-saved/index.md',
    {
      title: '实际 HTTP 文件收藏',
      sourceUrl: 'https://linux.do/t/topic/3091331',
      author: 'author',
      tags: ['HTTP 验收'],
      collection: '测试收藏'
    },
    '## 主楼\n作者：author · [原帖](https://linux.do/t/topic/3091331/1)\n\n主楼上下文\n\n## 第 8 楼\n作者：reply · [原帖](https://linux.do/t/topic/3091331/8)\n\n指定回复 HTTP 验收正文\n\n![私人图片](assets/saved.png)'
  );
  await fixture.put(
    'clippings/http-saved/assets/saved.png',
    await sharp({ create: { width: 24, height: 16, channels: 3, background: '#fff' } })
      .png()
      .toBuffer()
  );
  expect((await fixture.clippings.get('http-saved'))?.sections.map((section) => section.number)).toEqual([1, 8]);
  const password = randomUUID() + '-http-test';
  await initializeOwner(db, { password });
  const auth = await authenticatePassword(db, password);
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
      CONTENT_ROOT: fixture.root,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port)
    }
  });
  for (let index = 0; index < 50; index++) {
    if (server.exitCode !== null) throw new Error('Isolated built application exited during startup');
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
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
  }
  await db.end();
});

describe('built filesystem clipping HTTP boundary', () => {
  it('protects private HTML and data requests while serving the owner file-backed collection and replies', async () => {
    for (const path of ['/clippings', '/clippings/http-saved']) {
      const anonymous = await fetch(origin + path, { redirect: 'manual' });
      expect(anonymous.status).toBe(303);
      expect(anonymous.headers.get('location')).toContain('/login?next=');
      expect(anonymous.headers.get('cache-control')).toContain('private, no-store');
      const data = await fetch(origin + path + '/__data.json', { redirect: 'manual' });
      expect(data.headers.get('cache-control')).toContain('private, no-store');
      const body = await data.text();
      expect(body).not.toContain('指定回复 HTTP 验收正文');
      if (data.status === 200)
        expect(JSON.parse(body)).toMatchObject({ type: 'redirect', location: expect.stringContaining('/login?next=') });
      else expect([303, 401]).toContain(data.status);
    }
    const library = await fetch(origin + '/clippings?tag=' + encodeURIComponent('HTTP 验收'), { headers: { cookie } });
    expect(library.status).toBe(200);
    expect(await library.text()).toContain('/clippings/http-saved');
    const detail = await fetch(origin + '/clippings/http-saved', { headers: { cookie } });
    expect(detail.status).toBe(200);
    const html = await detail.text();
    for (const content of ['指定回复 HTTP 验收正文', '原帖回复', 'id="post-8"', 'noindex, nofollow, noarchive'])
      expect(html).toContain(content);
    expect(html).not.toContain('giscus.app');
    expect(detail.headers.get('cache-control')).toContain('private, no-store');
  });

  it('protects local clipping assets for GET and HEAD and keeps retired imports unavailable without weakening CSRF', async () => {
    const asset = origin + '/clippings-assets/http-saved/assets/saved.png';
    for (const method of ['GET', 'HEAD']) {
      const anonymous = await fetch(asset, { method });
      expect(anonymous.status).toBe(401);
      expect(anonymous.headers.get('cache-control')).toContain('private, no-store');
      const authorized = await fetch(asset, { method, headers: { cookie } });
      expect(authorized.status).toBe(200);
      expect(authorized.headers.get('content-type')).toContain('image/png');
      expect(authorized.headers.get('cache-control')).toContain('private, no-store');
      if (method === 'GET') expect((await authorized.arrayBuffer()).byteLength).toBeGreaterThan(0);
      else expect(await authorized.text()).toBe('');
    }
    const retired = await fetch(origin + '/api/clippings/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: '{"action":"ping"}'
    });
    expect(retired.status).toBe(404);
    const forged = await fetch(origin + '/workspace?/reload', {
      method: 'POST',
      headers: { cookie, origin: 'https://linux.do', 'content-type': 'application/x-www-form-urlencoded' },
      body: ''
    });
    expect(forged.status).toBe(403);
  });
});
