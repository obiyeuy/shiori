import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const execute = promisify(execFile);

// Run the real entrypoint, replacing only its expensive child executables.
// Reusing real Vitest here would recursively execute this test for a unit directory.
async function verify(args: string[], failTests = false) {
  const directory = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification', 'runner-selection', randomUUID());
  await mkdir(resolve(directory, 'scripts'), { recursive: true });
  await copyFile('scripts/verify-retained.mjs', resolve(directory, 'scripts/verify-retained.mjs'));
  await copyFile('scripts/retain-generated.cjs', resolve(directory, 'scripts/retain-generated.cjs'));
  await writeFile(resolve(directory, 'tsconfig.json'), '{}');
  const probe = `const fs=require('node:fs');
fs.appendFileSync(process.env.VERIFY_COMMAND_TRACE,JSON.stringify({script:process.argv[1],args:process.argv.slice(2)})+'\\n');
if(process.env.VERIFY_FAIL_TESTS==='true'&&process.argv[1].endsWith('/vitest.mjs'))process.exitCode=1;
`;
  const probeModule = `import fs from 'node:fs';
fs.appendFileSync(process.env.VERIFY_COMMAND_TRACE,JSON.stringify({script:process.argv[1],args:process.argv.slice(2)})+'\\n');
if(process.env.VERIFY_FAIL_TESTS==='true'&&process.argv[1].endsWith('/vitest.mjs'))process.exitCode=1;
`;
  for (const file of [
    'node_modules/@sveltejs/kit/svelte-kit.js',
    'node_modules/svelte-check/bin/svelte-check',
    'node_modules/vitest/vitest.mjs',
    'node_modules/vite/bin/vite.js',
    'scripts/build-worker.mjs',
    'scripts/production-smoke.ts'
  ]) {
    await mkdir(resolve(directory, file, '..'), { recursive: true });
    await writeFile(resolve(directory, file), /\.(mjs|ts)$/.test(file) ? probeModule : probe);
  }
  const trace = resolve(directory, 'commands.jsonl');
  let code = 0;
  try {
    await execute(process.execPath, ['scripts/verify-retained.mjs', ...args], {
      cwd: directory,
      env: { ...process.env, VERIFY_COMMAND_TRACE: trace, VERIFY_FAIL_TESTS: String(failTests) }
    });
  } catch (error) {
    const failure = error as { code: unknown };
    if (typeof failure.code !== 'number') throw error;
    code = failure.code;
  }
  const commands = (await readFile(trace, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { script: string; args: string[] });
  return { code, commands };
}

describe('retained verification test selection', () => {
  it('passes a unit directory to Vitest instead of widening to database tests', async () => {
    const { code, commands } = await verify(['--tests', 'tests/unit']);
    expect(code).toBe(0);
    expect(commands.find((command) => command.script.endsWith('/vitest.mjs'))?.args).toEqual(['run', 'tests/unit']);
  });
  it('preserves nested directories and filename filters alongside build mode', async () => {
    const { code, commands } = await verify(['--tests', 'tests/unit/public', 'media-http', '--build']);
    expect(code).toBe(0);
    expect(commands.find((command) => command.script.endsWith('/vitest.mjs'))?.args).toEqual([
      'run',
      'tests/unit/public',
      'media-http'
    ]);
    expect(commands.find((command) => command.script.endsWith('/vite.js'))).toEqual({
      script: expect.stringMatching(/\/vite\.js$/),
      args: ['build']
    });
    expect(commands.at(-1)?.script).toMatch(/\/build-worker\.mjs$/);
  });
  it('continues to support explicit test files', async () => {
    const { code, commands } = await verify(['--tests', 'tests/unit/auth.test.ts']);
    expect(code).toBe(0);
    expect(commands.find((command) => command.script.endsWith('/vitest.mjs'))?.args).toEqual([
      'run',
      'tests/unit/auth.test.ts'
    ]);
  });
  it('keeps unfiltered tests as an explicit full-suite invocation', async () => {
    const { code, commands } = await verify(['--tests']);
    expect(code).toBe(0);
    expect(commands.find((command) => command.script.endsWith('/vitest.mjs'))?.args).toEqual(['run']);
  });
  it('stops before building and returns failure when selected tests fail', async () => {
    const { code, commands } = await verify(['--tests', 'tests/unit', '--build'], true);
    expect(code).toBe(1);
    expect(commands.some((command) => command.script.endsWith('/vite.js'))).toBe(false);
  });
  it('builds app and worker before production smoke without forwarding its flag to Vitest', async () => {
    const { code, commands } = await verify(['--tests', 'tests/unit', '--smoke']);
    expect(code).toBe(0);
    expect(commands.find((command) => command.script.endsWith('/vitest.mjs'))?.args).toEqual(['run', 'tests/unit']);
    expect(commands.slice(-3).map((command) => command.script.split('/').at(-1))).toEqual([
      'vite.js',
      'build-worker.mjs',
      'production-smoke.ts'
    ]);
  });
});
