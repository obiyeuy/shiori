import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(path, 'utf8');

describe('public shell route boundary', () => {
  it('keeps the root layout free of the public shell so private pages do not download it', () => {
    const root = source('src/routes/+layout.svelte');
    expect(root).not.toMatch(/import[^;]*PublicLayout/);
    expect(root).toContain('{@render children()}');
    for (const path of ['src/routes/workspace/+layout.svelte', 'src/routes/login/+page.svelte'])
      expect(source(path)).not.toMatch(/PublicLayout|components\/public\/Public/);
  });

  it('renders the public shell from the (public) group and search, except for standalone games', () => {
    const group = source('src/routes/(public)/+layout.svelte');
    expect(group).toContain("import PublicLayout from '$lib/components/public/PublicLayout.svelte'");
    expect(group).toContain("publicShellProps(page.data, 'listing')");
    expect(group).toContain("startsWith('/(public)/games/')");
    const search = source('src/routes/search/+layout.svelte');
    expect(search).toContain("publicShellProps(page.data, 'search')");
  });

  it('keeps load errors inside the public shell for both route groups', () => {
    for (const path of ['src/routes/(public)/+error.svelte', 'src/routes/search/+error.svelte']) {
      expect(existsSync(path), path).toBe(true);
      expect(source(path)).toContain('PublicError');
    }
  });
});
