import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('workspace visual boundary', () => {
  it('exposes the shared theme and font controls inside the workspace shell', () => {
    const layout = source('src/routes/workspace/+layout.svelte');
    const tokens = source('src/lib/components/ui/tokens.css');
    expect(layout).toContain('workspace-shell');
    expect(layout).toContain('workspace-theme-popover');
    expect(layout).toContain('font-size');
    expect(layout).toContain('主题色相');
    expect(layout).not.toContain('WorkspaceAppearance');
    expect(layout).not.toContain('data-workspace-theme');
    expect(tokens).toContain('--workspace-canvas');
    expect(tokens).toContain('--workspace-sidebar');
    expect(tokens).toContain('--workspace-accent');
    expect(tokens).not.toContain('workspace-shell[data-workspace-theme');
  });
});
