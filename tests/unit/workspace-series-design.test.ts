import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('workspace series editorial layout', () => {
  it('opens one editor from a group directory rather than expanding every form', () => {
    const page = source('src/lib/components/workspace/GroupDirectory.svelte');
    expect(page).toContain('{#if data.editing}');
    expect(page).toContain('编辑{label}');
  });

  it('keeps ordered members and accessible, styled selects', () => {
    const form = source('src/lib/components/workspace/SeriesForm.svelte');
    expect(form).toContain('aria-label={`上移 ${titleFor(id)}`}');
    expect(form).toContain('aria-label={`下移 ${titleFor(id)}`}');
    expect(form).toContain('class="select-field"');
    expect(form).toContain("import Select from '$lib/components/ui/Select.svelte'");
    expect(form).toContain('只有点击保存后才生效');
  });
});
