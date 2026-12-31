import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORKSPACE_SHELL_SOURCES, readRawSources } from '../helpers/source';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('workspace dashboard information architecture', () => {
  it('organizes the private navigation around the overview, site settings, and operations', () => {
    const layout = readRawSources(WORKSPACE_SHELL_SOURCES);
    expect(layout).toContain("label: '工作台'");
    expect(layout).toContain("label: '站点与主题'");
    expect(layout).toContain("label: '系统与安全'");
    expect(layout).toContain("['/clippings', '私密收藏'");
    expect(layout).toContain('command-bar');
    expect(layout).toContain('workspace-shell');
    for (const retired of ['/workspace/content', '/workspace/media', '/workspace/schedules', '新建内容'])
      expect(layout).not.toContain(retired);
  });

  it('summarizes the Markdown content library and offers an index refresh on the overview', () => {
    const overview = source('src/routes/workspace/+page.svelte');
    expect(overview).toContain('action="?/reload"');
    expect(overview).toContain('内容库分布');
    expect(overview).toContain('data.counts.byType');
    expect(overview).toContain('data.contentWarnings');
    expect(overview).toContain('data.contentSync');
    expect(overview).not.toContain('/workspace/content');
    expect(overview).not.toContain('title={warning.path}');
  });
});
