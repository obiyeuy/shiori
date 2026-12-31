import { describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import SearchHighlight from '$lib/components/public/SearchHighlight.svelte';
import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
import ReadingContext from '$lib/components/public/ReadingContext.svelte';
import SceneBanner from '$lib/components/public/SceneBanner.svelte';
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

  it('closes and clears an open image lightbox when MarkdownPreview html changes', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    const state = new SvelteMap([['html', '<p><img src="/images/makeine-anna.png" alt="旧图"></p>']]);
    const instance = mount(MarkdownPreview, {
      target,
      props: {
        get html() {
          return state.get('html')!;
        }
      }
    });
    flushSync();
    try {
      await vi.waitFor(() => expect(target.querySelector('.image-preview-trigger')).not.toBeNull());
      target.querySelector<HTMLButtonElement>('.image-preview-trigger')!.click();
      await vi.waitFor(() => expect(target.querySelector<HTMLDialogElement>('dialog.image-lightbox')?.open).toBe(true));
      expect(target.querySelector('dialog.image-lightbox img')?.getAttribute('alt')).toBe('旧图');

      state.set('html', '<p>新文章无图片</p>');
      flushSync();
      await vi.waitFor(() =>
        expect(target.querySelector<HTMLDialogElement>('dialog.image-lightbox')?.open).toBe(false)
      );
      expect(target.querySelector('dialog.image-lightbox img')).toBeNull();
    } finally {
      unmount(instance);
      target.remove();
    }
  });

  it('sanitizes unsafe SceneBanner image URLs and credit links before rendering', () => {
    const view = render(SceneBanner, {
      siteName: '测试站点',
      banner: {
        desktop: '/images/%2e%2e/clippings-assets/secret/a.png',
        mobile: 'https://user:pass@evil.test/a.png',
        x: 50,
        y: 50,
        credit: '恶意来源',
        source: 'javascript:alert(1)'
      },
      themeBanner: {
        src: '/images/makeine-img_visual03.jpg',
        credit: '安全主题',
        source: 'javascript:alert(2)'
      },
      mode: 'section'
    });
    const creditLink = view.querySelector<HTMLAnchorElement>('a.credit');
    expect(creditLink).toBeNull();
    expect(view.querySelector('span.credit')?.textContent).toBe('安全主题');
    expect(view.querySelector('img')?.getAttribute('src')).not.toContain('clippings-assets');
    expect(view.querySelector('source')).toBeNull();
  });
});
