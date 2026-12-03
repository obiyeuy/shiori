import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readSource(resolve(process.cwd(), 'src/routes/workspace/+layout.svelte'), 'utf8');

describe('workspace visual background', () => {
  it('keeps the operational surface readable over a dynamic theme atmosphere', () => {
    expect(source).toContain('workspace-atmosphere');
    expect(source).toContain('/images/makeine-img_visual09.jpg');
    expect(source).toContain('background:transparent');
    expect(source).toContain('workspace-theme-popover');
    const tokens = readSource(resolve(process.cwd(), 'src/lib/components/ui/tokens.css'), 'utf8');
    expect(tokens).toContain('--workspace-canvas:var(--canvas)');
    expect(tokens).not.toContain('html:has(.workspace-shell){font-size:100%}');
  });
});
