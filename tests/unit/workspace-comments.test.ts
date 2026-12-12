import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { WORKSPACE_SHELL_SOURCES, readRawSources } from '../helpers/source';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

// Comments are configured in the packaged site configuration.
it('keeps comment configuration in the site file and drops the retired comments page from navigation', () => {
  expect(JSON.parse(source('src/lib/config/site.json')).giscus.repo).toBe('obiyeuy/shiori');
  expect(readRawSources(WORKSPACE_SHELL_SOURCES)).not.toContain('/workspace/comments');
  expect(existsSync(resolve(process.cwd(), 'src/routes/workspace/comments/+page.server.ts'))).toBe(false);
});
