import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, type AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { testDatabase } from '../tests/helpers/database.js';
import { getTestDatabaseUrl } from './integration-database.mjs';
import { initializeOwner } from '../src/lib/server/auth/service.js';
import { ContentRepository } from '../src/lib/server/content/repository.js';
import { PublicationService } from '../src/lib/server/publish/service.js';

const root = process.env.SITE_VERIFY_ROOT;
if (!root) throw new Error('Retained production verification required');
const output = resolve(root, 'production-smoke');
await mkdir(output, { mode: 0o700 });
const connection = new URL(getTestDatabaseUrl());
const db = await testDatabase();
const execute = promisify(execFile);
let server: ChildProcess | undefined;

function requireResult(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function availablePort() {
  const probe = createServer();
  await new Promise<void>((accept) => probe.listen(0, '127.0.0.1', accept));
  const port = (probe.address() as AddressInfo).port;
  await new Promise<void>((accept, reject) => probe.close((error) => (error ? reject(error) : accept())));
  return port;
}

try {
  const ownerPassword = 'production-smoke-only-owner-password';
  await initializeOwner(db, { password: ownerPassword });
  const repo = new ContentRepository(db),
    service = new PublicationService(db);
  const id = await repo.createContent('note');
  await repo.saveDraft(
    id,
    { title: 'Production smoke note', slug: 'production-smoke-note', body: 'Compiled worker publication.' },
    0
  );
  const schedule = await service.createSchedule(id, {
    key: randomUUID(),
    revision: 1,
    expectedScheduleRevision: null,
    runAt: new Date(Date.now() + 60_000)
  });
  await db.query("UPDATE schedules SET run_at=now()-interval '1 minute' WHERE id=$1", [schedule.id]);
  const appEnvironment = {
    ...process.env,
    NODE_OPTIONS: '',
    NODE_ENV: 'production',
    DATABASE_URL: '',
    PGHOST: connection.hostname,
    PGPORT: connection.port || '5432',
    PGDATABASE: decodeURIComponent(connection.pathname.slice(1)),
    PGUSER: decodeURIComponent(connection.username),
    PGPASSWORD: decodeURIComponent(connection.password),
    PGOPTIONS: db.options.options ?? '',
    SESSION_SECRET: 'production-smoke-session-secret-only-123456789',
    MEDIA_ROOT: resolve(output, 'unused-media'),
    PUBLIC_SITE_URL: 'http://127.0.0.1'
  };
  const workerImage = process.env.SMOKE_WORKER_IMAGE;
  if (workerImage) {
    // Retain the stopped container. The production filesystem is actually mounted read-only.
    const container = 'personal-site-worker-smoke-' + randomUUID().slice(0, 8);
    await execute(
      'docker',
      [
        'run',
        '--name',
        container,
        '--read-only',
        '--network',
        'host',
        '--user',
        '1000:1000',
        '--cap-drop',
        'ALL',
        '--security-opt',
        'no-new-privileges:true',
        ...[
          'NODE_ENV',
          'PGHOST',
          'PGPORT',
          'PGDATABASE',
          'PGUSER',
          'PGPASSWORD',
          'PGOPTIONS',
          'SESSION_SECRET',
          'MEDIA_ROOT',
          'PUBLIC_SITE_URL'
        ].flatMap((name) => ['--env', name]),
        workerImage,
        'node',
        'workers/scripts/schedule-worker.js',
        '--once'
      ],
      { env: appEnvironment, timeout: 60_000 }
    );
  } else {
    // Exercise the same compiled entry without granting any filesystem write permission.
    await execute(
      process.execPath,
      [
        '--permission',
        `--allow-fs-read=${resolve('.')}`,
        '--allow-addons',
        resolve(root, 'workers/scripts/schedule-worker.js'),
        '--once'
      ],
      { env: appEnvironment, timeout: 30_000 }
    );
  }
  requireResult(
    (await db.query('SELECT status FROM schedules WHERE id=$1', [schedule.id])).rows[0]?.status === 'completed',
    'Compiled production worker did not publish its due schedule'
  );
  requireResult(
    (await db.query("SELECT state FROM operation_status WHERE key='schedule-scan'")).rows[0]?.state === 'success',
    'Production worker did not record a successful scan'
  );
  const base = 'http://127.0.0.1:' + (await availablePort());
  server = spawn(process.execPath, [resolve(root, 'app/index.js')], {
    env: { ...appEnvironment, PUBLIC_SITE_URL: base, ORIGIN: base, HOST: '127.0.0.1', PORT: new URL(base).port },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  // Drain logs without publishing connection details or credentials in CI output.
  server.stdout?.resume();
  server.stderr?.resume();
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error('Production HTTP server exited during startup');
    try {
      if ((await fetch(base + '/login')).ok) {
        ready = true;
        break;
      }
    } catch {
      /* Wait for the adapter-node listener. */
    }
    await new Promise((accept) => setTimeout(accept, 100));
  }
  requireResult(ready, 'Production HTTP server did not become ready');
  const home = await fetch(base),
    html = await home.text();
  requireResult(
    home.status === 200 && html.includes('Production smoke note'),
    'Production home did not render the published fixture'
  );
  const asset = html.match(/\/[_]app\/immutable\/[^"'\s<>]+\.(?:css|js)/)?.[0];
  requireResult(asset, 'Production HTML did not reference a built asset');
  const assetResponse = await fetch(base + asset);
  requireResult(assetResponse.status === 200, 'Built production asset was unavailable');
  const anonymous = await fetch(base + '/workspace', { redirect: 'manual' });
  requireResult(anonymous.status === 303, 'Production workspace did not require login');
  const login = await fetch(base + '/login', {
    method: 'POST',
    redirect: 'manual',
    headers: { origin: base, accept: 'text/html' },
    body: new URLSearchParams({ password: ownerPassword })
  });
  requireResult(login.status === 303, 'Production login did not succeed');
  const session = login.headers.get('set-cookie')?.split(';')[0];
  requireResult(session, 'Production login did not set a session cookie');
  const workspace = await fetch(base + '/workspace', { headers: { cookie: session } });
  requireResult(workspace.status === 200, 'Production session did not authorize the workspace');
  const report = {
    state: 'success',
    at: new Date().toISOString(),
    worker: workerImage ? 'read-only Docker container' : 'Node filesystem write permission denied',
    publishedSchedules: 1,
    homeStatus: home.status,
    assetStatus: assetResponse.status,
    loginStatus: login.status,
    workspaceStatus: workspace.status
  };
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx', mode: 0o600 });
  console.log('Production smoke passed:', JSON.stringify(report));
} finally {
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise<void>((accept) => server!.once('exit', () => accept()));
  }
  await db.end();
}
