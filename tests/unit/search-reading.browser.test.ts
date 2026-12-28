import { describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import SearchHighlight from '$lib/components/public/SearchHighlight.svelte';
import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
import ReadingContext from '$lib/components/public/ReadingContext.svelte';
import { focusSearchShortcut } from '$lib/components/public/search-shortcut';
import { render } from '../helpers/render';

describe('search and reading interactions', () => {
  it('renders hostile query and source as inert text nodes with semantic marks', () => {
    const source = '<script>alert(1)</script><img src=x onerror=alert(1)> 中文 Ｃ＋＋';
    const view = render(SearchHighlight, { text: source, terms: ['<script>', '中文', 'c++'] });
    expect(view.textContent).toBe(source);
    expect(view.querySelector('script, img')).toBeNull();
    expect([...view.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['<script>', '中文', 'Ｃ＋＋']);
  });
  it('focuses with slash on desktop and protects editing, composition and modifier keys', () => {
    const input = document.createElement('input');
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    document.body.append(input, editor);
    const listener = (event: KeyboardEvent) => focusSearchShortcut(event, input);
    window.addEventListener('keydown', listener);
    try {
      const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      expect(document.activeElement).toBe(input);
      expect(event.defaultPrevented).toBe(true);
      for (const target of [input, editor]) {
        target.focus();
        const editing = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
        target.dispatchEvent(editing);
        expect(editing.defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(target);
      }
      for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }]) {
        const modified = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true, ...extra });
        document.body.dispatchEvent(modified);
        expect(modified.defaultPrevented).toBe(false);
      }
    } finally {
      window.removeEventListener('keydown', listener);
      input.remove();
      editor.remove();
    }
  });
  it('copies exact code and announces success and failure without duplicate buttons', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const view = render(MarkdownPreview, { html: '<pre><code>&lt;tag&gt;中文\n  x</code></pre>' });
      await vi.waitFor(() => expect(view.querySelectorAll('.code-copy')).toHaveLength(1));
      const button = view.querySelector<HTMLButtonElement>('.code-copy')!;
      button.click();
      await vi.waitFor(() => expect(button.textContent).toBe('已复制'));
      expect(writeText).toHaveBeenCalledWith('<tag>中文\n  x');
      expect(button.getAttribute('aria-label')).toBe('代码已复制');
      writeText.mockRejectedValueOnce(new Error('denied'));
      button.click();
      await vi.waitFor(() => expect(view.querySelector('[role="status"]')?.textContent).toContain('复制失败'));
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
  it('keeps the mobile outline collapsed and marks the current chapter after scrolling', async () => {
    const body = document.createElement('div');
    body.id = 'reading-body';
    body.style.height = '2400px';
    body.innerHTML = '<h2 id="章节">章节</h2><div style="height:1000px"></div><h3 id="下节">下节</h3>';
    document.body.append(body);
    try {
      const view = render(ReadingContext, {
        mode: 'outline',
        html: '<h2>章节</h2><h3>下节</h3>',
        currentId: 'one',
        navigation: { series: null, previous: null, next: null, related: [] }
      });
      flushSync();
      expect(view.querySelector('details')?.open).toBe(false);
      await vi.waitFor(() => expect(view.querySelector('a[aria-current="location"]')?.textContent).toBe('章节'));
      body.querySelector('h3')!.scrollIntoView();
      window.dispatchEvent(new Event('scroll'));
      await vi.waitFor(() => expect(view.querySelector('a[aria-current="location"]')?.textContent).toBe('下节'));
    } finally {
      body.remove();
      window.scrollTo(0, 0);
    }
  });
});
