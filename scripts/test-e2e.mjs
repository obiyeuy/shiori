import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const base = resolve('.local/verification');
await mkdir(base, { recursive: true });
const root = await mkdtemp(resolve(base, 'site-regression-'));
console.log('End-to-end output:', root);
const child = spawn(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--config', 'playwright.site.config.ts', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: { ...process.env, SITE_VERIFY_ROOT: root }
  }
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.once('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.once('exit', async (code) => {
  process.exitCode = code ?? 1;
  if (code === 0) {
    const { stats } = JSON.parse(await readFile(resolve(root, 'results.json'), 'utf8'));
    if (!stats.expected || stats.skipped || stats.unexpected || stats.flaky) {
      console.error('End-to-end gate requires passing tests without skips, failures or retries:', stats);
      process.exitCode = 1;
      return;
    }
    console.log(`End-to-end gate: ${stats.expected} passed, ${stats.skipped} skipped, ${stats.unexpected} failed.`);
    const actual = await realpath(root);
    if (!actual.startsWith((await realpath(base)) + sep) || actual !== root)
      throw new Error('Unexpected test output path');
    await rm(root, { recursive: true });
    console.log('Disposable end-to-end output removed.');
  } else console.error('Failure artifacts retained:', root);
});
