import { expect, it } from 'vitest';
import { flushSync } from 'svelte';
import ContentHealth from '../../src/lib/components/workspace/ContentHealth.svelte';
import type { ContentHealth as Health, HealthIssueKind } from '../../src/lib/server/operations/content-health';
import { render, text } from '../helpers/render';

const kinds: HealthIssueKind[] = [
  'drafts',
  'scheduled',
  'missingSummary',
  'missingTags',
  'missingCover',
  'missingDraft',
  'largeImages',
  'brokenImages',
  'invalidImages',
  'orphanAssets',
  'brokenLinks'
];
function sample(): Health {
  return {
    checkedAt: '2026-12-29T00:00:00Z',
    available: true,
    scanned: 8,
    scannedAssets: 12,
    counts: Object.fromEntries(kinds.map((kind) => [kind, 0])) as Health['counts'],
    issues: Object.fromEntries(
      kinds.map((kind) => [kind, [] as Health['issues'][HealthIssueKind]])
    ) as Health['issues'],
    warnings: []
  };
}
function click(view: HTMLElement, label: string) {
  const button = [...view.querySelectorAll('button')].find((button) => button.textContent?.startsWith(label));
  expect(button).toBeDefined();
  button!.click();
  flushSync();
  return button!;
}

it('keeps aggregate counts stable while filtering categories and announces the selected result count', () => {
  const health = sample();
  Object.assign(health.counts, { brokenImages: 2, brokenLinks: 3, drafts: 1, missingDraft: 4 });
  const view = render(ContentHealth, { health });
  expect([...view.querySelectorAll('dd')].map((node) => text(node))).toEqual(['10', '2', '3', '4']);
  expect(view.querySelectorAll('details')).toHaveLength(11);
  expect(click(view, '媒体资源').getAttribute('aria-pressed')).toBe('true');
  expect(view.querySelectorAll('details')).toHaveLength(4);
  expect(text(view.querySelector('[role="status"]'))).toBe('当前显示 4 个类别');
  click(view, '发布状态');
  expect([...view.querySelectorAll('summary span')].map((node) => text(node))).toEqual(['草稿', '未来排期']);
  expect(text(view.querySelector('.health-overview'))).toContain('全部提示 10');
});

it('shows an empty state for a zero-only filter and restores categories when the toggle is cleared', () => {
  const view = render(ContentHealth, { health: sample() });
  click(view, '站内链接');
  const toggle = view.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  toggle.click();
  flushSync();
  expect(view.querySelectorAll('details')).toHaveLength(0);
  expect(text(view)).toContain('此筛选下暂无提示');
  toggle.click();
  flushSync();
  expect(view.querySelectorAll('details')).toHaveLength(1);
});

it('renders repair guidance, omitted-detail counts and untrusted paths as text without destructive controls', () => {
  const health = sample();
  health.counts.orphanAssets = 12;
  health.issues.orphanAssets = [
    { path: '<img src=x onerror=alert(1)>', detail: '<script>unsafe</script>', bytes: 123 }
  ];
  const view = render(ContentHealth, { health });
  expect(text(view)).toContain('还有 11 条未展开');
  expect(text(view)).toContain('先核对外部链接、历史文章与恢复途径');
  expect(text(view)).toContain('<img src=x onerror=alert(1)>');
  expect(text(view)).toContain('123 字节');
  expect(view.querySelector('img, script, form, a')).toBeNull();
});

it('marks incomplete diagnostics explicitly and keeps warnings visible across filters', () => {
  const health = sample();
  health.available = false;
  health.warnings = ['部分正文无法解析'];
  const view = render(ContentHealth, { health });
  expect(text(view.querySelector('[role="alert"]'))).toContain('体检未完成');
  click(view, '文头规范');
  expect(text(view)).toContain('暂无已检查记录');
  expect(text(view.querySelector('.health-warnings'))).toContain('部分正文无法解析');
});
