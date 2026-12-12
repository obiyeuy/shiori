import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

describe('client dependency boundary', () => {
  const eslint = new ESLint();
  for (const filePath of ['src/lib/client/boundary-probe.ts', 'src/lib/components/public/BoundaryProbe.svelte']) {
    const wrap = (source: string) => (filePath.endsWith('.svelte') ? `<script lang="ts">${source}</script>` : source);
    it(`rejects server runtime dependencies in ${filePath}`, async () => {
      for (const path of ['$lib/server/config', '../../server/config', 'node:fs', '$env/dynamic/private']) {
        const [result] = await eslint.lintText(wrap(`import {value} from '${path}'; console.log(value);`), {
          filePath
        });
        expect(result.messages.some((message) => message.ruleId === '@typescript-eslint/no-restricted-imports')).toBe(
          true
        );
      }
    });
    it(`permits erased server type imports in ${filePath}`, async () => {
      const [result] = await eslint.lintText(
        wrap(
          "import type {PublicDetailNavigation} from '$lib/server/public-queries'; export type Navigation=PublicDetailNavigation;"
        ),
        { filePath }
      );
      expect(result.messages).toEqual([]);
    });
  }
  it('continues to permit runtime configuration in server loaders', async () => {
    const [result] = await eslint.lintText(
      "import {runtimeConfigFromEnv} from '$lib/server/config'; export const load=()=>runtimeConfigFromEnv();",
      { filePath: 'src/routes/probe/+page.server.ts' }
    );
    expect(result.messages).toEqual([]);
  });
});

it('deploys only web and retains existing Docker resources', async () => {
  const directory = resolve('.local/deploy-test', randomUUID());
  await mkdir(directory, { recursive: true });
  const trace = resolve(directory, 'commands.txt');
  await writeFile(resolve(directory, 'docker'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$SITE_DEPLOY_TRACE"\n', {
    mode: 0o700
  });
  await promisify(execFile)('sh', ['ops/site.sh', 'deploy'], {
    env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, SITE_DEPLOY_TRACE: trace }
  });
  const commands = (await readFile(trace, 'utf8')).trim().split('\n');
  expect(commands).toEqual([
    expect.stringMatching(/--profile web config --quiet$/),
    expect.stringMatching(/--profile web build web$/),
    expect.stringMatching(/--profile web up -d --wait --wait-timeout 120 web$/),
    expect.stringMatching(/--profile web ps$/)
  ]);
});
