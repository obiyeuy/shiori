import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { WORKSPACE_SHELL_SOURCES, readRawSources } from '../helpers/source';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// Comment settings now live only in site settings; the standalone route has been removed.
it('keeps comment configuration in site settings and drops the retired comments page from navigation', () => {
  expect(source('src/routes/workspace/settings/+page.svelte')).toContain('评论连接');
  expect(readRawSources(WORKSPACE_SHELL_SOURCES)).not.toContain('/workspace/comments');
  expect(existsSync(resolve(process.cwd(), 'src/routes/workspace/comments/+page.server.ts'))).toBe(false);
});
