import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../src/lib/server/auth/password.js';

const root = process.env.SITE_VERIFY_ROOT;
if (!root) throw new Error('SITE_VERIFY_ROOT required');
const output = resolve(root, 'production-smoke');
await mkdir(resolve(output, 'content/articles'), { recursive: true });
await writeFile(
  resolve(output, 'content/articles/smoke.md'),
  '---\nfeatured: true\ndate: 2026-01-01\n---\n# Smoke note\n\nFile content smoke.'
);
const password = randomBytes(24).toString('base64url');
const secret = randomBytes(32).toString('hex');
let server: ChildProcess | undefined;
let log = '';
const checks: string[] = [];
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
  checks.push(message);
}
try {
  const probe = createServer();
  await new Promise<void>((accept) => probe.listen(0, '127.0.0.1', accept));
  const address = probe.address();
  if (!address || typeof address === 'string') throw new Error('No free port');
  const port = address.port;
  await new Promise<void>((accept) => probe.close(() => accept()));
  const privateOrigin = `http://127.0.0.1:${port}`;
  const publicOrigin = `http://localhost:${port}`;
  const headers = (origin: string) => ({ 'x-forwarded-host': new URL(origin).host, 'x-forwarded-proto': 'http' });
  const request = (path: string, origin = privateOrigin, init: RequestInit = {}) =>
    fetch(privateOrigin + path, {
      ...init,
      redirect: 'manual',
      headers: { accept: 'text/html', ...headers(origin), ...Object.fromEntries(new Headers(init.headers)) }
    });
  server = spawn(process.execPath, [resolve(root, 'app/index.js')], {
    env: {
      ...process.env,
      ORIGIN: undefined,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      PUBLIC_SITE_URL: publicOrigin,
      PRIVATE_SITE_ORIGINS: privateOrigin,
      SESSION_SECRET: secret,
      OWNER_PASSWORD_DIGEST: await hashPassword(password),
      GITHUB_CLIENT_ID: '',
      GITHUB_CLIENT_SECRET: '',
      GITHUB_OWNER_ID: '',
      CONTENT_ROOT: resolve(output, 'content'),
      PROTOCOL_HEADER: 'x-forwarded-proto',
      HOST_HEADER: 'x-forwarded-host'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  server.stdout?.on('data', (data) => {
    log += data;
  });
  server.stderr?.on('data', (data) => {
    log += data;
  });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error('Built application exited');
    try {
      if ((await request('/')).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Startup. */
    }
    await new Promise((accept) => setTimeout(accept, 100));
  }
  check(ready, 'production application started without a database');
  const publicPage = await (await request('/', publicOrigin)).text();
  check(publicPage.includes('Smoke note'), 'packaged homepage reads file content');
  check(
    !/href=["']\/(?:login|workspace|clippings)(?:[/?"'])/.test(publicPage),
    'public HTML contains no private navigation links'
  );
  for (const path of [
    '/workspace',
    '/workspace/__data.json',
    '/clippings',
    '/clippings-assets/saved/a.png',
    '/login',
    '/logout',
    '/auth/github',
    '/auth/github/callback'
  ]) {
    const response = await request(path, publicOrigin);
    check(
      response.status === 404 && !response.headers.has('location') && (await response.text()) === 'Not Found',
      `public ${path} returns plain 404`
    );
  }
  check((await request('/workspace')).status === 303, 'private workspace requires login');
  const loginPage = await request('/login');
  check(loginPage.ok, 'private login page is available');
  const login = await request('/login', privateOrigin, {
    method: 'POST',
    headers: { origin: privateOrigin },
    body: new URLSearchParams({ password })
  });
  const setCookie = login.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0];
  check(login.status === 303, `login redirects after authentication (status ${login.status})`);
  check(
    /httponly/i.test(setCookie) && /samesite=lax/i.test(setCookie),
    `login issues a signed HttpOnly Lax cookie (present ${Boolean(setCookie)})`
  );
  check(
    (await request('/workspace', privateOrigin, { headers: { cookie } })).ok,
    'signed session opens private workspace'
  );
  const forbidden = await request('/workspace/appearance?/saveStudio', privateOrigin, {
    method: 'POST',
    headers: { cookie, origin: privateOrigin },
    body: new URLSearchParams({ studioConfig: '{}' })
  });
  check(forbidden.status === 403, 'production theme saving returns 403');
  const csrf = await request('/workspace?/reload', privateOrigin, {
    method: 'POST',
    headers: { cookie, origin: publicOrigin },
    body: new URLSearchParams()
  });
  check(csrf.status === 403, 'private mutations reject cross-entrance CSRF');
  const logout = await request('/logout', privateOrigin, {
    method: 'POST',
    headers: { cookie, origin: privateOrigin }
  });
  check(
    logout.status === 303 && (logout.headers.get('set-cookie') ?? '').includes('Max-Age=0'),
    'logout clears the session cookie'
  );
  console.log(JSON.stringify({ ok: true, checks }, null, 2));
} finally {
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit');
    server.kill('SIGTERM');
    await stopped;
  }
  await writeFile(resolve(output, 'server.log'), log);
  await writeFile(resolve(output, 'checks.json'), JSON.stringify(checks, null, 2));
}
