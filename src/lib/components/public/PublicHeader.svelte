<script lang="ts">
  import { tick } from 'svelte';
  import { page } from '$app/state';
  import { onElementError } from '$lib/actions/media-events';
  import {
    getHeaderMoreLinks,
    getHeaderPrimaryLinks,
    getMobileMenuGroups,
    isPublicPathActive,
    type PublicNavContext
  } from '$lib/content/public-nav';
  import { optimizedImage, type ThemePack } from '$lib/theme/packs';
  import { dismissOnLeave } from './dismiss-on-leave';
  import NavIcon from './NavIcon.svelte';
  import PublicThemePopover from './PublicThemePopover.svelte';
  import type { PublicPreferences } from './public-preferences.svelte';

  let {
    siteName,
    nav,
    prefs,
    packs,
    activePack,
    scene,
    overScene
  }: {
    siteName: string;
    nav: PublicNavContext;
    prefs: PublicPreferences;
    /** Packs offered in the theme popover; empty when visitors may not switch. */
    packs: ThemePack[];
    activePack: ThemePack;
    /** The header floats over a scene banner instead of sitting in the page flow. */
    scene: boolean;
    /** The page is still scrolled within the banner, so the header renders transparent. */
    overScene: boolean;
  } = $props();

  let menuOpen = $state(false);
  let moreOpen = $state(false);
  let settingsOpen = $state(false);
  let avatarFallback = $state(false);
  let menuButton: HTMLButtonElement;
  let moreButton: HTMLButtonElement;
  let colorButton: HTMLButtonElement;

  const primaryLinks = getHeaderPrimaryLinks();
  const moreLinks = $derived(getHeaderMoreLinks(nav));
  const mobileGroups = $derived(getMobileMenuGroups(nav));
  const avatarSrc = $derived(
    avatarFallback ? '/images/makeine-anna.png' : optimizedImage(activePack.images.avatar, 40)
  );
  const isActive = (href: string) => isPublicPathActive(page.url.pathname, href);

  $effect(() => {
    void activePack.images.avatar;
    avatarFallback = false;
  });
  $effect(() => {
    void page.url.pathname;
    moreOpen = false;
    settingsOpen = false;
    menuOpen = false;
  });

  function closeMenu() {
    menuOpen = false;
    menuButton?.focus();
  }
  function closeMore() {
    moreOpen = false;
    moreButton?.focus();
  }
  async function closeColorSettings() {
    settingsOpen = false;
    await tick();
    colorButton?.focus();
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      if (settingsOpen) closeColorSettings();
      else if (menuOpen) closeMenu();
      else if (moreOpen) closeMore();
    }
  }}
/>
<header
  use:dismissOnLeave={{ open: menuOpen, close: () => (menuOpen = false) }}
  class="site-header"
  class:scene-header={scene}
  class:over-scene={overScene && !menuOpen}
>
  <div class="nav-inner">
    <a class="brand-profile" href="/" aria-label={`${siteName}首页`}
      ><img
        src={avatarSrc}
        alt="站点头像"
        width="34"
        height="34"
        use:onElementError={() => (avatarFallback = true)}
      /><span class="brand-profile-copy"><strong>{siteName}</strong><small>记录、创作与小小日常</small></span></a
    >
    <nav class="desktop-nav" aria-label="主要导航">
      {#each primaryLinks as { href, label, icon } (href)}<a
          {href}
          class:active={isActive(href)}
          aria-current={isActive(href) ? 'page' : undefined}><NavIcon name={icon} />{label}</a
        >{/each}<a
        href="/search"
        class:active={isActive('/search')}
        aria-current={isActive('/search') ? 'page' : undefined}><NavIcon name="search" />搜索</a
      >
      <div class="more-nav" role="group" use:dismissOnLeave={{ open: moreOpen, close: () => (moreOpen = false) }}>
        <button
          bind:this={moreButton}
          class="more-trigger"
          type="button"
          aria-expanded={moreOpen}
          aria-controls="more-links"
          onclick={() => {
            settingsOpen = false;
            moreOpen = !moreOpen;
          }}><NavIcon name="more" />更多</button
        >{#if moreOpen}<div id="more-links" class="menu">
            {#each moreLinks as { href, label, icon } (href)}<a
                {href}
                class:active={isActive(href)}
                aria-current={isActive(href) ? 'page' : undefined}
                onclick={() => (moreOpen = false)}><NavIcon name={icon} />{label}</a
              >{/each}
          </div>{/if}
      </div>
    </nav>
    <div class="header-actions">
      <button
        class="icon-action font-cycle"
        type="button"
        aria-label={prefs.fontHint}
        title={prefs.fontHint}
        onclick={() => prefs.cycleFont()}><NavIcon name="type" /></button
      >
      <button
        class="icon-action theme-cycle"
        type="button"
        aria-label={prefs.themeHint}
        title={prefs.themeHint}
        onclick={() => prefs.cycleTheme()}><NavIcon name={prefs.currentTheme.icon} /></button
      >
      <div class="color-region">
        <button
          bind:this={colorButton}
          class="icon-action color-trigger"
          type="button"
          aria-label="主题颜色"
          title="主题颜色"
          aria-expanded={settingsOpen}
          aria-controls="theme-colors"
          aria-haspopup="dialog"
          onclick={() => {
            if (settingsOpen) closeColorSettings();
            else settingsOpen = true;
          }}><NavIcon name="palette" /></button
        >
        {#if settingsOpen}<PublicThemePopover {prefs} {packs} {activePack} onclose={closeColorSettings} />{/if}
      </div>
      <button
        bind:this={menuButton}
        class="menu-toggle"
        type="button"
        aria-label={menuOpen ? '关闭菜单' : '打开菜单'}
        aria-expanded={menuOpen}
        aria-controls="mobile-menu"
        onclick={() => {
          if (menuOpen) closeMenu();
          else menuOpen = true;
        }}><NavIcon name="more" /></button
      >
    </div>
  </div>

  {#if menuOpen}<nav id="mobile-menu" class="mobile-menu" aria-label="移动端导航">
      {#each mobileGroups as group (group.label)}
        <div class="mobile-group">
          <strong>{group.label}</strong>{#each group.links as { href, label, icon } (href)}<a
              {href}
              class:active={isActive(href)}
              aria-current={isActive(href) ? 'page' : undefined}
              onclick={closeMenu}><NavIcon name={icon} />{label}</a
            >{/each}
        </div>
      {/each}
    </nav>{/if}
</header>

<style>
  .site-header {
    position: sticky;
    top: 0;
    z-index: 20;
    font-family: var(--font-display);
    background: color-mix(in srgb, var(--canvas) 94%, var(--primary) 6%);
    border-bottom: 1px solid color-mix(in srgb, var(--primary) 18%, var(--line));
  }
  .site-header.scene-header {
    position: fixed;
    inset: 0 0 auto;
    background: transparent;
    border-bottom-color: transparent;
    box-shadow: none;
  }
  .site-header.scene-header:not(.over-scene) {
    background: var(--glass-bg-strong);
    border-bottom-color: var(--glass-border);
    box-shadow: 0 6px 24px #1d24420d;
    backdrop-filter: blur(18px) saturate(1.2);
    -webkit-backdrop-filter: blur(18px) saturate(1.2);
  }
  .site-header.over-scene {
    background: transparent;
    border-bottom-color: transparent;
    color: white;
    box-shadow: none;
  }
  .nav-inner {
    position: relative;
    max-width: 1320px;
    min-height: 64px;
    margin: auto;
    padding: 7px 22px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
  }
  .brand-profile {
    display: flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: inherit;
    min-width: 0;
    flex-shrink: 0;
  }
  .brand-profile img {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .brand-profile-copy {
    display: grid;
    line-height: 1.3;
    gap: 2px;
    white-space: nowrap;
  }
  .brand-profile-copy strong {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 0.875rem;
  }
  .brand-profile-copy small {
    font-size: 0.625rem;
    color: var(--muted);
  }
  .over-scene .brand-profile-copy small {
    color: #e8eff6;
  }
  .desktop-nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-width: 0;
  }
  .desktop-nav a,
  .desktop-nav .more-trigger {
    position: relative;
    display: inline-flex;
    gap: 4px;
    align-items: center;
    min-height: 34px;
    padding: 5px 8px;
    border-radius: 7px;
    color: inherit;
    text-decoration: none;
    font-size: 0.75rem;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .desktop-nav a:hover,
  .desktop-nav .more-trigger:hover {
    color: var(--primary);
  }
  .desktop-nav a.active {
    background: transparent;
    color: var(--primary);
    box-shadow: none;
  }
  .desktop-nav a::after,
  .desktop-nav .more-trigger::after {
    content: '';
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 0;
    height: 2px;
    border-radius: 99px;
    background: currentColor;
    transform: translateX(-50%);
    transition: width 0.2s ease;
  }
  .desktop-nav a:hover::after,
  .desktop-nav .more-trigger:hover::after,
  .desktop-nav a.active::after {
    width: 20px;
  }
  .over-scene .desktop-nav a:hover,
  .over-scene .desktop-nav a.active {
    background: transparent;
    color: #fff;
    box-shadow: none;
  }
  .more-nav {
    position: relative;
  }
  .more-trigger {
    border: 0;
    background: transparent;
    color: inherit;
    font-weight: inherit;
    cursor: pointer;
    list-style: none;
  }
  .more-trigger::-webkit-details-marker {
    display: none;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 30;
    display: grid;
    min-width: 132px;
    padding: 7px;
    background: var(--panel-bg);
    color: var(--text);
    text-shadow: none;
    border: 1px solid var(--line);
    border-radius: 11px;
    box-shadow: var(--shadow-sm);
  }
  .menu a {
    color: var(--text) !important;
  }
  .header-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    flex-shrink: 0;
  }
  .color-region {
    position: relative;
    display: flex;
  }
  .over-scene .menu-toggle {
    background: transparent;
    color: #fff;
    border-color: #ffffff55;
  }
  .menu-toggle {
    display: none;
  }
  .mobile-menu {
    display: none;
  }
  .icon-action {
    display: inline-grid;
    place-items: center;
    flex: 0 0 40px;
    width: 40px;
    height: 40px;
    min-height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
  }
  .icon-action:hover {
    background: var(--soft);
    color: var(--primary);
  }
  .over-scene .icon-action:hover {
    background: #ffffff22;
    color: white;
  }
  @media (max-width: 1260px) {
    .brand-profile-copy small {
      display: none;
    }
    .desktop-nav a,
    .desktop-nav .more-trigger {
      padding-inline: 6px;
    }
  }
  @media (max-width: 1180px) {
    .nav-inner {
      gap: 12px;
    }
  }
  @media (max-width: 960px) {
    .brand-profile-copy {
      display: none;
    }
    .nav-inner {
      padding-inline: 14px;
      gap: 8px;
    }
    .desktop-nav {
      gap: 0;
    }
    .desktop-nav a,
    .desktop-nav .more-trigger {
      padding-inline: 5px;
      gap: 3px;
    }
  }
  @media (max-width: 767px) {
    .brand-profile-copy {
      display: grid;
    }
    .desktop-nav {
      display: none;
    }
    .menu-toggle {
      display: inline-grid;
      place-items: center;
    }
    .site-header,
    .site-header.scene-header {
      top: 8px;
      inset-inline: 8px;
      margin: 0;
      border-radius: 13px;
    }
    .nav-inner {
      padding-inline: 10px;
      grid-template-columns: 1fr auto;
    }
    .brand-profile-copy strong {
      font-size: 0.8125rem;
    }
    .header-actions {
      right: 10px;
      gap: 2px;
    }
    .mobile-menu {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      max-height: calc(100dvh - 90px - env(safe-area-inset-bottom));
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 14px 16px 16px;
      /* The floating music bar (z-index above the header) covers the bottom ~80px on phones;
         reserve that space so the last menu items can scroll above it. */
      padding-bottom: calc(96px + env(safe-area-inset-bottom));
      gap: 14px;
      background: var(--surface);
      border-top: 1px solid var(--line);
      border-radius: 0 0 13px 13px;
    }
    .mobile-group {
      display: grid;
      align-content: start;
      gap: 4px;
      min-width: 0;
    }
    .mobile-group strong {
      padding: 0 8px 4px;
      color: var(--muted);
      font-family: var(--font-display);
      font-weight: 600;
      font-size: 0.6875rem;
      line-height: 1.4;
      letter-spacing: 0.12em;
    }
    .mobile-menu a {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px;
      text-decoration: none;
      color: var(--text);
      min-height: 44px;
      font-size: 0.8125rem;
      border-radius: 8px;
    }
    .mobile-menu a.active {
      background: var(--soft);
      color: var(--focus);
    }
  }
  @media (max-width: 480px) {
    .mobile-menu {
      grid-template-columns: 1fr;
      gap: 10px;
    }
    .mobile-group {
      border-bottom: 1px solid var(--line);
      padding-bottom: 8px;
    }
    .mobile-group:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
  }
</style>
