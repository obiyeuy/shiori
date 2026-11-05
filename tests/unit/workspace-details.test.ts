import { compactSource, readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readSource(resolve(process.cwd(), path), 'utf8');

describe('workspace detail polish', () => {
  it('keeps keyboard focus visible and touch targets usable across the workspace shell', () => {
    const layout = source('src/routes/workspace/+layout.svelte');
    expect(layout).toContain('scroll-padding-top');
    expect(layout).toContain(':focus-visible');
    expect(layout).toContain('min-height:44px');
    expect(layout).toContain("['/workspace/comments','评论设置'");
  });
  it('protects long content rows and form controls on narrow screens', () => {
    const layout = source('src/routes/workspace/+layout.svelte');
    const content = source('src/routes/workspace/content/+page.svelte');
    expect(layout).toContain('overflow-wrap:anywhere');
    expect(layout).toContain("input[type='search']");
    expect(content).toContain(compactSource('<Notice error={form?.error} success={form?.success} />'));
    expect(source('src/lib/components/ui/Notice.svelte')).toContain('aria-live="polite"');
  });
});
