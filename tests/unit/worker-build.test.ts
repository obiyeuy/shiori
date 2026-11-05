import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

const execute = promisify(execFile);
it('starts the compiled worker with filesystem writes forbidden and no TypeScript runtime', async () => {
  const root = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification', 'worker-build', randomUUID());
  await mkdir(root, { recursive: true });
  let built = { code: 0, stderr: '' };
  try {
    await execute(process.execPath, ['scripts/build-worker.mjs', resolve(root, 'workers')]);
  } catch (error) {
    built = { code: Number((error as { code: unknown }).code), stderr: String((error as { stderr: unknown }).stderr) };
  }
  expect(built).toEqual({ code: 0, stderr: '' });
  const { stdout, stderr } = await execute(
    process.execPath,
    [
      '--permission',
      `--allow-fs-read=${resolve('.')}`,
      '--allow-addons',
      resolve(root, 'workers/scripts/schedule-worker.js'),
      '--once'
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        NODE_ENV: 'test',
        DATABASE_URL: 'postgres://test@127.0.0.1:1/worker_bootstrap_test',
        PGHOST: undefined,
        PGPORT: undefined,
        PGDATABASE: undefined,
        PGUSER: undefined,
        PGPASSWORD: undefined,
        SESSION_SECRET: 'worker-build-test-session-secret-1234567',
        TMPDIR: resolve(root, 'must-not-be-created')
      }
    }
  );
  expect(stdout).toBe('');
  expect(stderr).toContain('排期扫描失败');
  expect(stderr).not.toMatch(/ERR_ACCESS_DENIED|ERR_MODULE_NOT_FOUND|ENOENT|tsx/);
}, 30000);
