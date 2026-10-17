import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';

const source=(path:string)=>readFileSync(resolve(process.cwd(),path),'utf8');

describe('workspace series editorial layout',()=>{
  it('uses a ruled directory instead of nested cards',()=>{
    const page=source('src/routes/workspace/series/+page.svelte');
    const form=source('src/lib/components/workspace/SeriesForm.svelte');
    expect(page).toContain('class="series-directory"');
    expect(page).toContain('class="series-entry"');
    expect(page).toContain('.series-entry{padding:20px 0 0;border-top:1px solid var(--line)}');
    expect(page).not.toContain('class="create-panel"');
    expect(page).not.toContain('border-radius:0 14px 0 0');
    expect(form).toContain('class="form-section"');
    expect(form).toContain('class="member-list"');
    expect(form).not.toContain('border-radius:16px');
  });

  it('keeps ordered members and accessible, styled selects',()=>{
    const form=source('src/lib/components/workspace/SeriesForm.svelte');
    expect(form).toContain('aria-label={`上移 ${titleFor(id)}`}');
    expect(form).toContain('aria-label={`下移 ${titleFor(id)}`}');
    expect(form).toContain('class="select-field"');
    expect(form).toContain('.select-field{appearance:none;');
    expect(form).toContain('只有点击保存后才生效');
  });
});
