import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readSource(resolve(process.cwd(), 'src/lib/components/ui/select.css'), 'utf8');
const component = readSource(resolve(process.cwd(), 'src/lib/components/ui/Select.svelte'), 'utf8');

describe('shared select styling', () => {
  it('styles single selects with a consistent, theme-aware affordance', () => {
    expect(component).toContain("import './select.css'");
    expect(source).toContain('appearance:none');
    expect(source).toContain('background-image:linear-gradient(45deg');
    expect(source).toContain('color-scheme:inherit');
    expect(source).toContain('::picker(select)');
    expect(source).toContain('inline-size:max-content');
  });

  it('keeps disabled selects readable and leaves multi-selects native', () => {
    expect(source).toContain('.ui-select:disabled{');
    expect(source).toContain('cursor:not-allowed');
    expect(component).toContain("'multiple'|'size'");
    expect(source).not.toContain('select{appearance:none');
  });
});
