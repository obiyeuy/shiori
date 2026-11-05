import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertTestDatabase, testDatabaseEnvironment } from './integration-database.mjs';

const { connectionString } = await assertTestDatabase();
const forwarded = process.argv.slice(2).filter((argument) => argument !== '--');
const args = ['node_modules/vitest/vitest.mjs', 'run', ...forwarded, '--config', 'vitest.integration.config.ts'];
const root = resolve(
  '.local/verification',
  new Date().toISOString().replaceAll(':', '-') + '-' + randomUUID().slice(0, 8)
);
await mkdir(resolve(root, 'tmp'), { recursive: true, mode: 0o700 });
const retain = resolve('scripts/retain-generated.cjs');
const env = {
  ...testDatabaseEnvironment(connectionString),
  SITE_VERIFY_ROOT: root,
  TMPDIR: resolve(root, 'tmp'),
  NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require=${retain}`].filter(Boolean).join(' ')
};
console.log(`Retained integration output: ${root}`);
const child = spawn(process.execPath, args, { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 1));
child.on('error', (error) => {
  console.error(error);
  process.exit(1);
});
