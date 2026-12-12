import { WORKSPACE_SHELL_SOURCES, compactSource, readSource, readSources } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readSource(resolve(process.cwd(), path), 'utf8');

describe('workspace detail polish', () => {
  it('keeps keyboard focus visible and touch targets usable across the workspace shell', () => {
    const layout = readSources(WORKSPACE_SHELL_SOURCES);
    expect(layout).toContain('scroll-padding-top');
    expect(layout).toContain('min-height:34px');
    expect(layout).toContain("['/workspace/operations','运行记录'");
  });
  it('protects long content rows and form controls on narrow screens', () => {
    const layout = readSources(WORKSPACE_SHELL_SOURCES);
    const settings = source('src/routes/workspace/appearance/+page.svelte');
    expect(layout).toContain('overflow-wrap:anywhere');
    expect(layout).toContain("input[type='search']");
    expect(settings).toContain(compactSource('<Notice error={form?.error} success={form?.success || studioNotice} />'));
    expect(source('src/lib/components/ui/Notice.svelte')).toContain('aria-live="polite"');
  });
});
