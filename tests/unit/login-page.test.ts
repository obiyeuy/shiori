import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'src/routes/login/+page.svelte'), 'utf8');

describe('login page visual direction', () => {
  it('uses the active theme artwork and frosted glass card without decorative arrows', () => {
    expect(source).toContain("import '$lib/components/ui/tokens.css';");
    expect(source).toContain('/images/makeine-img_visual09.jpg');
    expect(source).toContain('login-layout');
    expect(source).toContain('login-art');
    expect(source).toContain('var(--canvas)');
    expect(source).toContain('var(--primary)');
    expect(source).toContain('var(--font-display)');
    expect(source).toContain('.login-page::before');
    expect(source).not.toContain('↗');
    expect(source).not.toContain('→');
    expect(source).not.toContain('←');
  });
});
