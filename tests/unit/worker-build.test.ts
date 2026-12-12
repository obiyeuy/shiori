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
  const workerScript = resolve(root, 'workers/scripts/document-metadata-worker.js');
  const { stdout, stderr } = await execute(
    process.execPath,
    [
      '--permission',
      `--allow-fs-read=${resolve('.')}`,
      '--allow-worker',
      '--allow-addons',
      '-e',
      `const { Worker } = require('node:worker_threads');
       const w = new Worker(${JSON.stringify(workerScript)}, { workerData: { mode: 'analyze', bytes: Buffer.from('not-a-pdf'), name: 'broken.pdf' } });
       w.on('message', (msg) => { process.stdout.write(JSON.stringify(msg)); w.terminate(); });
       w.on('error', (err) => { process.stderr.write(String(err)); process.exit(1); });`
    ],
    {
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        NODE_ENV: 'test',
        TMPDIR: resolve(root, 'must-not-be-created')
      }
    }
  );
  expect(JSON.parse(stdout)).toMatchObject({ ok: false });
  expect(stderr).not.toMatch(/ERR_ACCESS_DENIED|ERR_MODULE_NOT_FOUND|ENOENT|tsx/);
}, 30000);
