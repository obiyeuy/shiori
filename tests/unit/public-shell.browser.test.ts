import { describe, expect, it } from 'vitest';
import { flushSync } from 'svelte';
import { cdp } from 'vitest/browser';
import '../../src/lib/components/ui/tokens.css';
import PublicHeader from '$lib/components/public/PublicHeader.svelte';
import PublicFooter from '$lib/components/public/PublicFooter.svelte';
import CategoryBar from '$lib/components/public/CategoryBar.svelte';
import { PublicPreferences } from '$lib/components/public/public-preferences.svelte';
import { BUILTIN_THEME_PACKS } from '$lib/theme/packs';
import { setPage } from '../helpers/app-page.svelte';
import { render } from '../helpers/render';

const pack = BUILTIN_THEME_PACKS[0];
const header = (isOwner: boolean, privateOrigin = true) =>
  render(PublicHeader, {
    siteName: '测试站',
    nav: { isOwner, privateOrigin, hasTools: true, hasPublicServices: true },
    prefs: new PublicPreferences(),
    packs: BUILTIN_THEME_PACKS,
    activePack: pack,
    scene: false,
    overScene: false
  });
const hrefs = (root: Element, selector: string) =>
  [...root.querySelectorAll<HTMLAnchorElement>(selector)].map((link) => link.getAttribute('href'));
const press = (key: string) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  flushSync();
};

describe('public shell navigation', () => {
  it('keeps private links out of every anonymous surface', () => {
    setPage('/articles');
    const view = header(false);
    view.querySelector<HTMLButtonElement>('.more-trigger')!.click();
    view.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    flushSync();
    const footer = render(PublicFooter, { siteName: '测试站', nav: { isOwner: false } });
    const bar = render(CategoryBar, { path: '/articles', isOwner: false });
    for (const links of [
      hrefs(view, '#more-links a'),
      hrefs(view, '#mobile-menu a'),
      hrefs(footer, 'a'),
      hrefs(bar, 'a')
    ])
      expect(links).not.toContain('/clippings');
    expect(hrefs(view, '#more-links a')).toContain('/login');
    expect(view.querySelector('.desktop-nav a[href="/articles"]')?.getAttribute('aria-current')).toBe('page');
    expect(view.querySelector('#mobile-menu a[href="/articles"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('hides all private links on public desktop and mobile surfaces even with owner context', () => {
    setPage('/articles');
    const view = header(true, false);
    view.querySelector<HTMLButtonElement>('.more-trigger')!.click();
    view.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    flushSync();
    const footer = render(PublicFooter, { siteName: '测试站', nav: { isOwner: true, privateOrigin: false } });
    const bar = render(CategoryBar, { path: '/articles', isOwner: true, privateOrigin: false });
    for (const element of [view, footer, bar])
      for (const href of ['/login', '/workspace', '/clippings']) expect(hrefs(element, 'a')).not.toContain(href);
  });

  it('offers clippings and the workspace to the owner', () => {
    setPage('/');
    const view = header(true);
    view.querySelector<HTMLButtonElement>('.more-trigger')!.click();
    flushSync();
    expect(hrefs(view, '#more-links a')).toEqual(expect.arrayContaining(['/clippings', '/workspace']));
    expect(hrefs(view, '#more-links a')).not.toContain('/login');
  });

  it('closes the colour popover before the mobile menu on Escape and marks the active pack', () => {
    setPage('/notes');
    const view = header(false);
    view.querySelector<HTMLButtonElement>('.menu-toggle')!.click();
    view.querySelector<HTMLButtonElement>('.color-trigger')!.click();
    flushSync();
    const cards = view.querySelectorAll('.public-pack-card');
    expect(cards.length).toBe(BUILTIN_THEME_PACKS.length);
    expect(cards[0].getAttribute('aria-pressed')).toBe('true');
    press('Escape');
    expect(view.querySelector('#theme-colors')).toBeNull();
    expect(view.querySelector('#mobile-menu')).not.toBeNull();
    press('Escape');
    expect(view.querySelector('#mobile-menu')).toBeNull();
  });
});

describe('theme tokens', () => {
  const probe = () => {
    const el = document.createElement('div');
    el.style.color = 'var(--canvas)';
    document.body.append(el);
    const value = getComputedStyle(el).color;
    el.remove();
    return { canvas: value, scheme: getComputedStyle(document.documentElement).colorScheme };
  };
  const reference = (color: string) => {
    const el = document.createElement('div');
    el.style.color = color;
    document.body.append(el);
    const value = getComputedStyle(el).color;
    el.remove();
    return value;
  };
  // CDPSession is an empty interface unless a provider augments it; the Playwright provider forwards `send`.
  const session = () => cdp() as unknown as { send(method: string, params: object): Promise<unknown> };
  const emulate = (value: 'light' | 'dark') =>
    session().send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });

  it.each([
    ['light', undefined, 'light'],
    ['light', 'system', 'light'],
    ['light', 'dark', 'dark'],
    ['dark', undefined, 'dark'],
    ['dark', 'system', 'dark'],
    ['dark', 'light', 'light']
  ] as const)('system %s with data-theme=%s resolves the %s palette', async (system, theme, expected) => {
    const root = document.documentElement;
    try {
      await emulate(system);
      if (theme) root.dataset.theme = theme;
      else delete root.dataset.theme;
      const light = reference('oklch(97.5% 0.008 262)');
      const dark = reference('oklch(17% 0.015 262)');
      expect(probe()).toEqual({ canvas: expected === 'dark' ? dark : light, scheme: expected });
    } finally {
      delete root.dataset.theme;
      await emulate('light');
    }
  });
});
