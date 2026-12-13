import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
describe('search and scene', () => {
  it('has workspace and layered wave treatment', () => {
    const s = readFileSync('src/routes/search/+page.svelte', 'utf8');
    expect(s).toContain('search-workspace');
    const b = readFileSync('src/lib/components/public/SceneBanner.svelte', 'utf8');
    expect((b.match(/class="wave/g) || []).length).toBeGreaterThanOrEqual(3);
  });
  it('limits the public search input to the server validation length', () => {
    const s = readFileSync('src/routes/search/+page.svelte', 'utf8');
    expect(s).toContain('name="q"');
    expect(s).toContain('maxlength="100"');
  });
});
