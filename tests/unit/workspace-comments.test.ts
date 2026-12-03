import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readSource(resolve(process.cwd(), 'src/routes/workspace/comments/+page.svelte'), 'utf8');

describe('workspace comments accessibility', () => {
  it('announces the current configuration and names external windows', () => {
    expect(source).toContain('class="config-status" role="status" aria-live="polite" aria-atomic="true"');
    expect(source).toContain('target="_blank" rel="noopener noreferrer"');
    expect(source).toContain('class="sr-only">（在新窗口打开）</span>');
    expect(source).toContain('<span aria-hidden="true">↗</span>');
  });

  it('gives the recent content list a descriptive relationship and touch-safe controls', () => {
    expect(source).toContain('aria-describedby="recent-content-help"');
    expect(source).toContain('aria-label="最近编辑的内容评论状态"');
    expect(source).toContain('class="comment-state"');
    expect(source).toContain('id="recent-content-help"');
    expect(source).toContain('min-height:30px');
    expect(source).toContain('.sr-only{');
  });

  it('presents the configuration area inside a frosted glass card', () => {
    expect(source).toContain('.configuration{');
    expect(source).toContain('background:var(--glass-bg)');
    expect(source).toContain('border-radius:15px');
  });
});
