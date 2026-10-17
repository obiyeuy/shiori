import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';

const source=readFileSync(resolve(process.cwd(),'src/lib/components/ui/tokens.css'),'utf8');

describe('shared select styling',()=>{
  it('styles single selects with a consistent, theme-aware affordance',()=>{
    expect(source).toContain('select:not([multiple]):not([size]){appearance:none');
    expect(source).toContain('background-image:linear-gradient(45deg');
    expect(source).toContain('color-scheme:inherit');
    expect(source).toContain('select:not([multiple]):not([size]) option{background:var(--surface-raised);color:var(--text)}');
  });

  it('keeps disabled selects readable and leaves multi-selects native',()=>{
    expect(source).toContain('select:not([multiple]):not([size]):disabled{background-color:var(--soft);color:var(--muted);cursor:not-allowed}');
    expect(source).not.toContain('select{appearance:none');
  });
});
