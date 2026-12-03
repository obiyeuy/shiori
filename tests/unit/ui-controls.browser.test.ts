import { describe, expect, it } from 'vitest';
import Notice from '$lib/components/ui/Notice.svelte';
import { render } from '../helpers/render';

describe('shared notice', () => {
  it('announces errors assertively and successes politely', () => {
    const view = render(Notice, { error: '保存失败', success: '已保存' });
    const error = view.querySelector('[role="alert"]');
    const success = view.querySelector('[role="status"]');
    expect(error?.textContent).toBe('保存失败');
    expect(error?.getAttribute('aria-live')).toBe('assertive');
    expect(success?.textContent).toBe('已保存');
    expect(success?.getAttribute('aria-live')).toBe('polite');
  });
});
