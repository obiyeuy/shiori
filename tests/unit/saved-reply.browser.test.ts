import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import SavedReply from '../../src/lib/components/public/SavedReply.svelte';
import '../../src/lib/components/ui/tokens.css';
import '../../src/lib/components/public/clippings.css';
import { render, settle } from '../helpers/render';
const post = {
  number: 8,
  name: '读者',
  author: 'reader',
  html: '<p>完整回复的正文仍然保留。</p>',
  url: 'https://linux.do/t/topic/10/8',
  updatedAt: '2026-12-02T12:00:00Z',
  preview: '长回复的摘要',
  collapsible: true
};
describe('compact saved replies', () => {
  it('keeps long replies collapsed and allows expanding and collapsing with the native control', async () => {
    const view = render(SavedReply, { post });
    await settle();
    const details = view.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(view.querySelector('.saved-reply-preview')?.textContent).toBe(post.preview);
    view.querySelector('summary')!.click();
    await settle();
    expect(details.open).toBe(true);
    expect(getComputedStyle(view.querySelector('.saved-reply-preview')!).display).toBe('none');
    expect(view.querySelector('.markdown-content')?.textContent).toContain('完整回复的正文');
    view.querySelector('summary')!.click();
    await settle();
    expect(details.open).toBe(false);
  });
  it('keeps a short reply compact and opens a directly targeted long floor', async () => {
    const view = render(SavedReply, { post: { ...post, collapsible: false }, isAuthor: true });
    await settle();
    expect(view.querySelector('details')).toBeNull();
    expect(view.querySelector('.saved-author')?.textContent).toBe('楼主');
    expect(view.querySelector('article')!.getBoundingClientRect().height).toBeLessThan(150);
    const long = render(SavedReply, { post: { ...post, number: 9 } });
    await settle();
    const old = location.hash;
    location.hash = '#post-9';
    await settle();
    flushSync();
    expect(long.querySelector('details')!.open).toBe(true);
    location.hash = old;
  });
});
