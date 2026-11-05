import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { beforeAll, afterAll, it, expect } from 'vitest';
import type { Pool } from 'pg';
import { testDatabase } from '../helpers/database.js';
import { initializeOwner } from '../../src/lib/server/auth/service.js';

let db: Pool, server: ChildProcess;
let log = '';
const alias = 'http://127.0.0.1:5205',
  canonical = 'http://localhost:5205';
beforeAll(async () => {
  db = await testDatabase();
  await initializeOwner(db, { password: 'isolated-login-origin-password' });
  const root = resolve(process.env.SITE_VERIFY_ROOT ?? '.local', 'login-origin');
  await mkdir(root, { recursive: true });
  const args = ['node_modules/vite/bin/vite.js', '--host', '::', '--port', '5205', '--strictPort'];
  server = spawn(process.execPath, args, {
    env: {
      ...process.env,
      SITE_VERIFY_ROOT: root,
      HOST: '::',
      PORT: '5205',
      ORIGIN: canonical,
      PUBLIC_SITE_URL: canonical,
      PGOPTIONS: db.options.options,
      NODE_ENV: 'development',
      SESSION_SECRET: 'isolated-login-origin-secret-at-least-32'
    },
    stdio: 'pipe'
  });
  server.stdout?.on('data', (x) => {
    log += x;
  });
  server.stderr?.on('data', (x) => {
    log += x;
  });
  for (let i = 0; i < 200; i++) {
    if (server.exitCode !== null) throw new Error(log);
    try {
      if ((await fetch(canonical + '/login')).ok) return;
    } catch {
      /* startup */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('login origin server unavailable: ' + log);
}, 30000);
afterAll(async () => {
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((r) => server.once('exit', () => r()));
  }
  await db?.end();
});
it('redirects an alias login GET and HEAD to the canonical address with the return path intact', async () => {
  for (const method of ['GET', 'HEAD']) {
    const r = await fetch(alias + '/login?next=%2Fworkspace%2Fcontent', { method, redirect: 'manual' });
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe(canonical + '/login?next=%2Fworkspace%2Fcontent');
    expect(r.headers.get('cache-control')).toContain('no-store');
  }
});
it('logs in through an alias entry point and returns to the requested workspace page using a protected cookie', async () => {
  const form = await fetch(alias + '/login?next=%2Fworkspace%2Fcontent');
  expect(form.url).toBe(canonical + '/login?next=%2Fworkspace%2Fcontent');
  expect(form.status).toBe(200);
  const ok = await fetch(form.url, {
    method: 'POST',
    redirect: 'manual',
    headers: { accept: 'text/html', origin: canonical },
    body: new URLSearchParams({ password: 'isolated-login-origin-password' })
  });
  expect(ok.status).toBe(303);
  expect(ok.headers.get('location')).toBe('/workspace/content');
  const cookie = ok.headers.get('set-cookie')!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Lax/i);
  const workspace = await fetch(canonical + '/workspace/content', { headers: { cookie: cookie.split(';')[0] } });
  expect(workspace.status).toBe(200);
  expect(await workspace.text()).toContain('内容');
});
it('shows a normal wrong-password result and continues to reject untrusted and missing origins', async () => {
  const wrong = await fetch(canonical + '/login', {
    method: 'POST',
    headers: { accept: 'text/html', origin: canonical },
    body: new URLSearchParams({ password: 'incorrect-test-password' })
  });
  expect(wrong.status).toBe(401);
  expect(await wrong.text()).toContain('账号或密码错误');
  const before = (await db.query('SELECT count(*) FROM sessions')).rows[0].count;
  for (const origin of ['https://evil.test', alias, undefined])
    for (const json of [false, true]) {
      const r = await fetch(canonical + '/login', {
        method: 'POST',
        headers: {
          ...(origin ? { origin } : {}),
          'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded'
        },
        body: json ? '{}' : 'password=isolated-login-origin-password'
      });
      expect(r.status).toBe(403);
    }
  expect((await db.query('SELECT count(*) FROM sessions')).rows[0].count).toBe(before);
});
