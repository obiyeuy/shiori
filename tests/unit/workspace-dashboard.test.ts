import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('workspace dashboard information architecture', () => {
  it('organizes the private navigation around writing, library, and operations', () => {
    const layout = source('src/routes/workspace/+layout.svelte');
    expect(layout).toContain('写作');
    expect(layout).toContain('资料');
    expect(layout).toContain('运行');
    expect(layout).toContain('command-bar');
    expect(layout).toContain('workspace-shell');
  });

  it('keeps a visible quick-create writing entry on the overview', () => {
    const overview = source('src/routes/workspace/+page.svelte');
    expect(overview).toContain('QUICK START');
    expect(overview).toContain('开始写作');
    expect(overview).toContain('editorial-list');
    expect(overview).toContain('publish-queue');
  });
});

describe('workspace content management information architecture', () => {
  it('keeps writing actions and publishing status visible in the content list', () => {
    const content = source('src/routes/workspace/content/+page.svelte');
    expect(content).toContain('内容库');
    expect(content).toContain('发布管理');
    expect(content).toContain('content-list');
    expect(content).toContain('filters');
    expect(content).toContain('继续编辑');
    expect(content).toContain('status-tabs');
    expect(content).toContain('advanced-filters');
  });
});
