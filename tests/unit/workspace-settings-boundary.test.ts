import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readSource(resolve(process.cwd(), path), 'utf8');

describe('workspace settings scope', () => {
  it('keeps shared site settings separate from public appearance controls', () => {
    const settings = source('src/routes/workspace/settings/+page.svelte');
    const appearance = source('src/routes/workspace/appearance/+page.svelte');
    const nav = source('src/routes/workspace/+layout.svelte');
    expect(settings).toContain('站点内容与连接');
    expect(settings).not.toContain('name="publicAccent"');
    expect(settings).not.toContain('自定义色相');
    expect(appearance).toContain('name="publicAccent"');
    expect(appearance).toContain('外观与主题工作室');
    expect(nav).toMatch(/\['\/workspace\/appearance','外观与主题'(?:,|\])/);
  });
});
