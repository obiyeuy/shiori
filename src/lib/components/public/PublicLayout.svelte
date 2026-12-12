<script lang="ts">
  import { dismissOnLeave } from './dismiss-on-leave';
  import { onElementError } from '$lib/actions/media-events';
  import PersonalSpace from './PersonalSpace.svelte';
  import NavIcon from './NavIcon.svelte';
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import type { PublicRow } from '$lib/content/public';
  import { publicLabels } from '$lib/content/public';
  import type { PublicDetailNavigation } from '$lib/content/public';
  import CategoryBar from './CategoryBar.svelte';
  import ReadingSidebar from './ReadingSidebar.svelte';
  import { page } from '$app/state';
  import '$lib/components/ui/tokens.css';
  import { publicThemeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import SceneBanner, { type Banner } from './SceneBanner.svelte';
  import ContextSidebar from './ContextSidebar.svelte';
  import MusicPlayer from './MusicPlayer.svelte';
  import ClippingSidebar from './ClippingSidebar.svelte';
  import {
    BUILTIN_THEME_PACKS,
    PUBLIC_THEME_STORAGE_KEY,
    optimizedImage,
    resolveThemePack,
    type ThemePack
  } from '$lib/theme/packs';
  type PublicTheme = {
    accent: 'purple' | 'blue' | 'pink' | 'yellow' | 'graphite';
    hue: number;
    mode: 'system' | 'light' | 'dark';
    sceneBackground: boolean;
  };
  const defaultPublicTheme: PublicTheme = { accent: 'purple', hue: 275, mode: 'system', sceneBackground: true };
  let {
    children,
    tools = false,
    hasPublicServices = false,
    isOwner = false,
    publicTheme = defaultPublicTheme,
    siteName = '个人综合站',
    intro = '记录想法、分享作品，收藏日常。',
    banner = null,
    status = null,
    socialLinks = [],
    contextKind = 'listing'
  }: {
    children: Snippet;
    tools?: boolean;
    hasPublicServices?: boolean;
    isOwner?: boolean;
    publicTheme?: PublicTheme;
    siteName?: string;
    intro?: string;
    banner?: Banner | null;
    status?: { text: string; updatedAt: string | null } | null;
    socialLinks?: { label: string; url: string }[];
    contextKind?: 'home' | 'listing' | 'detail' | 'collection' | 'search' | 'static';
  } = $props();
  let theme = $state('system');
  let hue = $state(275);
  let fontSize = $state('normal');
  let menuOpen = $state(false);
  let scrollY = $state(0);
  let settingsOpen = $state(false);
  let backdrop = $state(true);
  let menuButton: HTMLButtonElement;
  let colorButton: HTMLButtonElement;
  let selectedPackId = $state<string | null>(null);
  let avatarFallback = $state(false);
  const studioData = $derived(
    page.data.themeStudio as
      { packs?: ThemePack[]; activePublicThemeId?: string; allowVisitorSwitch?: boolean } | undefined
  );
  const themePacks = $derived<ThemePack[]>(studioData?.packs?.length ? studioData.packs : BUILTIN_THEME_PACKS);
  const allowVisitorSwitch = $derived(studioData?.allowVisitorSwitch ?? true);
  const themeBootstrap = $derived(
    publicThemeBootstrap({
      ...publicTheme,
      // Lets the pre-paint script apply a visitor's saved pack colours without waiting for hydration.
      packs: allowVisitorSwitch
        ? Object.fromEntries(themePacks.map((pack) => [pack.id, { accent: pack.accent, hue: pack.hue }]))
        : undefined
    })
  );
  const activePack = $derived(
    resolveThemePack(themePacks, selectedPackId ?? studioData?.activePublicThemeId ?? 'makeine-summer')
  );
  const avatarSrc = $derived(
    avatarFallback ? '/images/makeine-anna.png' : optimizedImage(activePack.images.avatar, 40)
  );
  const themeBanner = $derived({
    src: activePack.images.heroBanner,
    mobileSrc: activePack.images.heroBannerMobile,
    x: activePack.images.focusX,
    y: activePack.images.focusY,
    credit: activePack.images.credit,
    source: activePack.images.source
  });
  $effect(() => {
    void activePack.images.avatar;
    avatarFallback = false;
  });
  function selectPublicPack(pack: ThemePack) {
    selectedPackId = pack.id;
    document.documentElement.dataset.color = pack.accent;
    // A pack carries its own hue; drop any manual hue override so the pack is not masked next visit.
    setHue(pack.hue, false);
    try {
      localStorage.removeItem('color-hue');
      localStorage.setItem(PUBLIC_THEME_STORAGE_KEY, pack.id);
    } catch {
      /* optional */
    }
  }
  const home = $derived(page.url.pathname === '/');
  const homeStats = $derived([
    { label: '近期记录', value: Array.isArray(page.data.updates) ? page.data.updates.length : 0 },
    { label: '精选内容', value: Array.isArray(page.data.featured) ? page.data.featured.length : 0 },
    { label: '公开作品', value: Array.isArray(page.data.projects) ? page.data.projects.length : 0 },
    { label: '实用工具', value: Array.isArray(page.data.tools) ? page.data.tools.length : 0 }
  ]);
  const clippingPage = $derived(/^\/clippings(?:\/|$)/.test(page.url.pathname));
  const detail = $derived(
    /^\/(articles|notes|moments|projects|tools|resources|clippings)\/[^/]+/.test(page.url.pathname)
  );
  const sceneMode = $derived(!backdrop ? 'off' : home ? 'home' : detail ? 'detail' : 'section');
  let sceneThreshold = $state(500);
  function measureScene(node: HTMLElement) {
    const shore = node.querySelector<SVGElement>('.shore');
    const update = () => {
      sceneThreshold = Math.max(
        0,
        node.getBoundingClientRect().height - (shore?.getBoundingClientRect().height ?? 0) - 80
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(node);
    if (shore) observer.observe(shore);
    update();
    return {
      destroy() {
        observer.disconnect();
      }
    };
  }
  const readingItem = $derived(detail ? (page.data.item as PublicRow | undefined) : undefined);
  const readingNavigation = $derived(detail ? (page.data.navigation as PublicDetailNavigation | undefined) : undefined);
  const searchFilters = $derived(
    contextKind === 'search' && page.data.input
      ? {
          q: page.data.input.q,
          types: page.data.input.type.map((type: string) => publicLabels[type as keyof typeof publicLabels] ?? type),
          tags: page.data.input.tag
        }
      : null
  );
  let contentRegion: HTMLDivElement;
  let entryAnimation: Animation | undefined;
  afterNavigate(() => {
    entryAnimation?.cancel();
    if (
      home ||
      !contentRegion ||
      document.documentElement.dataset.motion === 'reduced' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    entryAnimation = contentRegion.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ],
      { duration: 180, easing: 'ease-out' }
    );
  });
  onMount(() => () => entryAnimation?.cancel());
  const showScene = $derived(sceneMode !== 'off');
  const links = [
    ['/', '首页', 'home'],
    ['/articles', '文章', 'articles'],
    ['/notes', '笔记', 'notes'],
    ['/moments', '动态', 'moments'],
    ['/projects', '作品', 'projects'],
    ['/games', '小游戏', 'play']
  ];
  const extraLinks = $derived([
    ...(isOwner ? [['/clippings', '收藏', 'bookmark']] : []),
    ['/resources', '资源', 'resources'],
    ['/tags', '标签', 'tags'],
    ['/collections', '合集', 'series'],
    ['/series', '系列', 'series'],
    ['/about', '关于', 'about']
  ]);
  let moreOpen = $state(false);

  const section = $derived(
    [
      ...links,
      ...extraLinks,
      ['/tools', '工具', 'tools'],
      ['/services', '服务', 'tools'],
      ['/search', '搜索', 'search'],
      ['/updates', '全部记录', 'articles'],
      ['/privacy', '隐私说明', 'articles']
    ].find(([href]) => isActive(href))
  );
  const sceneLabel = $derived(section?.[1] ?? (detail ? '内容详情' : '站点栏目'));
  const sceneIcon = $derived(section?.[2] ?? 'more');
  $effect(() => {
    void page.url.pathname;
    moreOpen = false;
    settingsOpen = false;
    menuOpen = false;
  });
  const activePath = $derived(page.url.pathname);
  const isActive = (href: string) => activePath === href || activePath.startsWith(`${href}/`);
  function setHue(value: number, persist = true) {
    hue = value;
    document.documentElement.style.setProperty('--palette-hue', String(value));
    if (persist)
      try {
        localStorage.setItem('color-hue', String(value));
      } catch {
        /* optional */
      }
  }
  function setFontSize(value: string) {
    fontSize = value;
    document.documentElement.dataset.fontSize = value;
    try {
      localStorage.setItem('font-size', value);
      localStorage.setItem('font-scale-version', '2');
    } catch {
      /* optional */
    }
  }
  function setTheme(value: string, persist = true) {
    theme = value;
    document.documentElement.dataset.theme = value;
    if (persist)
      try {
        localStorage.setItem('theme', value);
      } catch {
        /* optional */
      }
  }
  const themeOptions = [
    { value: 'system', label: '跟随系统', icon: 'system' },
    { value: 'light', label: '浅色', icon: 'sun' },
    { value: 'dark', label: '深色', icon: 'moon' }
  ];
  const themeIndex = $derived(
    Math.max(
      0,
      themeOptions.findIndex((item) => item.value === theme)
    )
  );
  const currentTheme = $derived(themeOptions[themeIndex]);
  const nextTheme = $derived(themeOptions[(themeIndex + 1) % themeOptions.length]);
  const themeHint = $derived('当前：' + currentTheme.label + '；点击切换为' + nextTheme.label);
  function cycleTheme() {
    setTheme(nextTheme.value);
  }
  const fontOptions = [
    { value: 'small', label: '小号' },
    { value: 'normal', label: '标准' },
    { value: 'large', label: '大号' }
  ];
  const fontIndex = $derived(
    Math.max(
      0,
      fontOptions.findIndex((item) => item.value === fontSize)
    )
  );
  const fontHint = $derived(
    '字号：' + fontOptions[fontIndex].label + '；点击切换为' + fontOptions[(fontIndex + 1) % 3].label
  );
  function cycleFont() {
    setFontSize(fontOptions[(fontIndex + 1) % 3].value);
  }
  function setMotion(value: boolean) {
    document.documentElement.dataset.motion = value ? 'reduced' : 'full';
    try {
      localStorage.setItem('motion', value ? 'reduced' : 'full');
    } catch {
      /* optional */
    }
  }
  function closeMenu() {
    menuOpen = false;
    menuButton?.focus();
  }
  function closeColorSettings() {
    settingsOpen = false;
    colorButton?.focus();
  }
  onMount(() => {
    try {
      setTheme(publicTheme.mode, false);
      setHue(publicTheme.hue, false);
      backdrop = publicTheme.sceneBackground;
      document.documentElement.dataset.color = publicTheme.accent;
      document.documentElement.dataset.sceneBackground = String(backdrop);
      const value = localStorage.getItem('theme');
      if (value && ['light', 'dark', 'system'].includes(value)) setTheme(value);
      const savedBackdrop = localStorage.getItem('scene-background');
      if (savedBackdrop !== null) backdrop = savedBackdrop !== 'false';
      document.documentElement.dataset.sceneBackground = String(backdrop);
      const motion = localStorage.getItem('motion');
      if (motion === 'reduced') setMotion(true);
      const savedHue = localStorage.getItem('color-hue');
      if (savedHue && Number.isFinite(Number(savedHue))) setHue(Number(savedHue));
      if (allowVisitorSwitch) {
        const savedPack = localStorage.getItem(PUBLIC_THEME_STORAGE_KEY);
        if (savedPack && themePacks.some((p) => p.id === savedPack)) {
          selectedPackId = savedPack;
          const pack = resolveThemePack(themePacks, savedPack);
          document.documentElement.dataset.color = pack.accent;
          if (savedHue === null) setHue(pack.hue, false);
        }
      }
      const savedFont = localStorage.getItem('font-size');
      const oldScale = localStorage.getItem('font-scale-version') !== '2';
      if (savedFont && ['small', 'normal', 'large'].includes(savedFont))
        setFontSize(oldScale && savedFont === 'large' ? 'normal' : savedFont);
    } catch {
      /* optional */
    }
  });
</script>

<svelte:window
  bind:scrollY
  onkeydown={(e) => {
    if (e.key === 'Escape') {
      if (settingsOpen) closeColorSettings();
      else if (menuOpen) closeMenu();
      else moreOpen = false;
    }
  }}
/>
<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>
<a class="skip" href="#public-main">跳到主要内容</a>
<header
  use:dismissOnLeave={{ open: menuOpen, close: () => (menuOpen = false) }}
  class="site-header"
  class:scene-header={showScene}
  class:over-scene={showScene && scrollY < sceneThreshold && !menuOpen}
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
      {#each links as [href, label, icon]}<a
          {href}
          class:active={isActive(href)}
          aria-current={isActive(href) ? 'page' : undefined}><NavIcon name={icon} />{label}</a
        >{/each}<a
        href="/search"
        class:active={isActive('/search')}
        aria-current={isActive('/search') ? 'page' : undefined}><NavIcon name="search" />搜索</a
      >
      <div class="more-nav" role="group" use:dismissOnLeave={{ open: moreOpen, close: () => (moreOpen = false) }}>
        <button class="more-trigger" type="button" aria-expanded={moreOpen} onclick={() => (moreOpen = !moreOpen)}
          ><NavIcon name="more" />更多</button
        >{#if moreOpen}<div id="more-links" class="menu">
            {#if tools}<a
                href="/tools"
                class:active={isActive('/tools')}
                aria-current={isActive('/tools') ? 'page' : undefined}
                onclick={() => (moreOpen = false)}><NavIcon name="tools" />工具</a
              >{/if}{#if hasPublicServices}<a
                href="/services"
                class:active={isActive('/services')}
                aria-current={isActive('/services') ? 'page' : undefined}
                onclick={() => (moreOpen = false)}><NavIcon name="tools" />服务</a
              >{/if}{#each extraLinks as [href, label, icon]}<a {href} onclick={() => (moreOpen = false)}
                ><NavIcon name={icon} />{label}</a
              >{/each}{#if isOwner}<a href="/workspace" onclick={() => (moreOpen = false)}
                ><NavIcon name="settings" />工作台</a
              >{:else}<a href="/login" onclick={() => (moreOpen = false)}><NavIcon name="settings" />登录</a>{/if}
          </div>{/if}
      </div>
    </nav>
    <div class="header-actions">
      <button class="icon-action font-cycle" type="button" aria-label={fontHint} title={fontHint} onclick={cycleFont}
        ><NavIcon name="type" /></button
      >
      <button
        class="icon-action theme-cycle"
        type="button"
        aria-label={themeHint}
        title={themeHint}
        onclick={cycleTheme}><NavIcon name={currentTheme.icon} /></button
      >
      <div class="color-region" use:dismissOnLeave={{ open: settingsOpen, close: () => (settingsOpen = false) }}>
        <button
          bind:this={colorButton}
          class="icon-action color-trigger"
          type="button"
          aria-label="主题颜色"
          title="主题颜色"
          aria-expanded={settingsOpen}
          aria-controls="theme-colors"
          onclick={() => (settingsOpen ? closeColorSettings() : (settingsOpen = true))}
          ><NavIcon name="palette" /></button
        >
        {#if settingsOpen}<div
            id="theme-colors"
            role="dialog"
            aria-label="主题与配色"
            tabindex="-1"
            class="color-popover"
          >
            {#if allowVisitorSwitch && themePacks.length}
              <div class="pack-popover-head">
                <strong>切换二次元主题</strong>
                <span>{activePack.name}</span>
              </div>
              <div class="public-pack-grid">
                {#each themePacks as pack}
                  <button
                    type="button"
                    class="public-pack-card"
                    class:selected={pack.id === activePack.id}
                    aria-pressed={pack.id === activePack.id}
                    onclick={() => selectPublicPack(pack)}
                  >
                    <span class="public-pack-thumb"
                      ><img src={optimizedImage(pack.images.heroBanner, 120)} alt="" loading="lazy" /></span
                    >
                    <span class="public-pack-name">{pack.name}</span>
                  </button>
                {/each}
              </div>
            {/if}
            <div class="hue-heading"><label for="theme-hue">主题颜色</label><output>{hue}°</output></div>
            <input
              id="theme-hue"
              class="hue-slider"
              type="range"
              min="0"
              max="360"
              step="1"
              value={hue}
              aria-label="主题色相"
              oninput={(e) => setHue(Number(e.currentTarget.value))}
            />
          </div>{/if}
      </div>
      <button
        bind:this={menuButton}
        class="menu-toggle"
        type="button"
        aria-label={menuOpen ? '关闭菜单' : '打开菜单'}
        aria-expanded={menuOpen}
        aria-controls="mobile-menu"
        onclick={() => (menuOpen ? closeMenu() : (menuOpen = true))}><NavIcon name="more" /></button
      >
    </div>
  </div>

  {#if menuOpen}<nav id="mobile-menu" class="mobile-menu" aria-label="移动端导航">
      <div class="mobile-group">
        <strong>内容</strong
        >{#each [...links, ...(tools ? [['/tools', '工具', 'tools']] : [])] as [href, label, icon]}<a
            {href}
            class:active={isActive(href)}
            aria-current={isActive(href) ? 'page' : undefined}
            onclick={closeMenu}><NavIcon name={icon} />{label}</a
          >{/each}
      </div>
      <div class="mobile-group">
        <strong>展示</strong>{#if hasPublicServices}<a
            href="/services"
            class:active={isActive('/services')}
            aria-current={isActive('/services') ? 'page' : undefined}
            onclick={closeMenu}><NavIcon name="tools" />服务</a
          >{/if}<a
          href="/search"
          class:active={isActive('/search')}
          aria-current={isActive('/search') ? 'page' : undefined}
          onclick={closeMenu}><NavIcon name="search" />搜索</a
        ><a
          href="/about"
          class:active={isActive('/about')}
          aria-current={isActive('/about') ? 'page' : undefined}
          onclick={closeMenu}><NavIcon name="about" />关于</a
        >
      </div>
      <div class="mobile-group">
        <strong>站点</strong>{#each extraLinks.filter(([href]) => href !== '/about') as [href, label, icon]}<a
            {href}
            class:active={isActive(href)}
            aria-current={isActive(href) ? 'page' : undefined}
            onclick={closeMenu}><NavIcon name={icon} />{label}</a
          >{/each}{#if isOwner}<a href="/workspace" onclick={closeMenu}><NavIcon name="settings" />工作台</a>{:else}<a
            href="/login"
            onclick={closeMenu}><NavIcon name="settings" />登录</a
          >{/if}
      </div>
    </nav>{/if}
</header>
{#if showScene}<div use:measureScene>
    <SceneBanner
      {siteName}
      {banner}
      {themeBanner}
      mode={sceneMode === 'off' ? 'section' : sceneMode}
      fullHeight={!home}
      sectionLabel={sceneLabel}
      sectionIcon={sceneIcon}
    />
  </div>{/if}
<div
  class="public-shell"
  class:home-shell={home}
  class:aligned-shell={!home}
  class:listing-shell={contextKind === 'listing' && !home && !detail}
  class:search-shell={contextKind === 'search'}
  class:plain-background={!backdrop}
  id="public-main"
>
  <div class="profile-column">
    <PersonalSpace {siteName} {intro} {status} {socialLinks} portraitSrc={activePack.images.profileCard} />
    <div id="music-sidebar-slot"></div>
  </div>
  <div class="content-column">
    {#if !home}<CategoryBar path={page.url.pathname} {hasPublicServices} {isOwner} />{/if}
    <div class="route-content" bind:this={contentRegion}>{@render children()}</div>
  </div>
  <aside class="context-column">
    {#if clippingPage}<ClippingSidebar
        context={page.data.clippingContext}
      />{:else if readingItem && readingNavigation}<ReadingSidebar
        item={readingItem}
        navigation={readingNavigation}
      />{:else if contextKind === 'search'}<ContextSidebar
        kind="search"
        filters={searchFilters}
      />{:else}<ContextSidebar
        kind={home ? 'home' : 'listing'}
        label={sceneLabel}
        total={typeof page.data.total === 'number' ? page.data.total : null}
        selectedCount={Array.isArray(page.data.selected) ? page.data.selected.length : 0}
        stats={home ? homeStats : []}
      />{/if}
  </aside>
</div>
<MusicPlayer />
<footer>
  <div class="footer-inner">
    <p class="footer-signature">把好奇心写成记录，把过程留给以后。</p>
    <nav aria-label="页脚导航">
      <a href="/articles">文章</a><a href="/notes">笔记</a><a href="/projects">作品</a><a href="/games">小游戏</a
      >{#if isOwner}<a href="/clippings">收藏</a>{/if}{#if hasPublicServices}<a href="/services">服务</a>{/if}<a
        href="/about">关于</a
      ><a href="/rss.xml">RSS</a>
    </nav>
    <p class="muted">© {new Date().getFullYear()} {siteName}</p>
  </div>
</footer>

<style>
  .site-header,
  .public-shell,
  footer,
  .skip {
    font-family: var(--font-display);
  }
  .color-region {
    position: relative;
    display: flex;
  }
  .color-region .color-popover {
    right: 0;
    top: calc(100% + 12px);
  }
  :global(body:has(.public-shell)) {
    background-color: var(--canvas);
    background-image: radial-gradient(color-mix(in srgb, var(--primary) 8%, transparent) 1px, transparent 1px);
    background-size: 18px 18px;
  }
  :global(body:has(.public-shell.plain-background)) {
    background-image: none;
  }
  :global(html[data-scene-background='false'] body) {
    background-image: none !important;
  }
  .site-header {
    position: sticky;
    top: 0;
    z-index: 20;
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
  .color-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 12px);
    width: min(320px, calc(100vw - 24px));
    padding: 14px 16px;
    background: var(--surface-raised);
    color: var(--text);
    border: 1px solid var(--glass-border);
    border-radius: 18px;
    box-shadow: var(--shadow-md);
    z-index: 31;
    display: grid;
    gap: 10px;
  }
  .pack-popover-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.78rem;
  }
  .pack-popover-head span {
    color: var(--primary);
    font-size: 0.72rem;
    font-weight: 600;
  }
  .public-pack-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
    max-height: 196px;
    overflow-y: auto;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line);
  }
  .public-pack-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-height: 0;
    padding: 4px;
    border: 1.5px solid var(--line);
    border-radius: 11px;
    background: var(--canvas);
    text-align: left;
    overflow: hidden;
  }
  .public-pack-card:hover {
    border-color: var(--primary);
    background: var(--soft);
  }
  .public-pack-card.selected {
    border-color: var(--primary);
    background: var(--primary-soft);
  }
  .public-pack-thumb {
    display: block;
    width: 100%;
    height: 62px;
    flex-shrink: 0;
    border-radius: 7px;
    overflow: hidden;
  }
  .public-pack-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .public-pack-name {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0 2px 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hue-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .hue-heading label {
    font-size: 0.8125rem;
    margin: 0 0 10px;
  }
  .hue-heading output {
    font-size: 0.6875rem;
    color: var(--primary);
  }
  .hue-slider {
    width: 100%;
    height: 16px;
    min-height: 16px;
    padding: 0;
    margin: 0 0 4px;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }
  .hue-slider::-webkit-slider-thumb {
    appearance: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--surface-raised);
    border: 3px solid var(--primary);
  }
  .header-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    flex-shrink: 0;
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
  .public-shell {
    max-width: 1280px;
    margin: auto;
    padding: 26px 16px 64px;
    display: grid;
    grid-template-columns: 260px minmax(0, 680px) 260px;
    justify-content: center;
    gap: 16px;
    align-items: start;
    min-height: 75vh;
  }
  .home-shell,
  .aligned-shell {
    position: relative;
    max-width: 1400px;
    margin-top: 0;
    padding-top: 20px;
    z-index: 4;
    grid-template-columns: 260px minmax(0, 800px) 260px;
    gap: 20px;
  }
  .profile-column,
  .context-column {
    min-width: 0;
    position: sticky;
    top: 86px;
  }
  .context-column {
    overflow: visible;
  }
  .content-column {
    min-width: 0;
  }
  .context-column {
    padding: 0;
  }
  footer {
    border-top: 1px solid var(--line);
  }
  .footer-inner {
    max-width: 1440px;
    margin: auto;
    padding: 24px;
    display: flex;
    justify-content: space-between;
    gap: 24px;
    align-items: center;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .footer-signature {
    font-family: var(--font-display);
    font-weight: 400;
  }
  .footer-inner p {
    margin: 0;
  }
  .footer-inner nav {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
  }
  .footer-inner a {
    text-decoration: none;
    color: inherit;
  }
  .skip {
    position: fixed;
    left: 16px;
    top: 12px;
    transform: translateY(-200%);
    padding: 12px 16px;
    background: var(--surface);
    border-radius: 9px;
    z-index: 40;
  }
  .skip:focus {
    transform: none;
  }
  :global(.public-shell) {
    overflow-wrap: anywhere;
    scroll-margin-top: 84px;
  }
  :global(.public-shell :focus-visible) {
    scroll-margin-block: 84px;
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
    .public-shell {
      grid-template-columns: 220px minmax(0, 1fr) 220px;
      gap: 14px;
      padding-inline: 16px;
    }
    .home-shell,
    .aligned-shell {
      grid-template-columns: 220px minmax(0, 1fr) 220px;
    }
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
  @media (max-width: 760px) {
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
    .nav-inner {
      grid-template-columns: 1fr auto;
    }
    .mobile-menu {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      max-height: calc(100dvh - 90px - env(safe-area-inset-bottom));
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 14px 16px 16px;
      gap: 14px;
      background: var(--surface);
      border-top: 1px solid var(--line);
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
  @media (max-width: 950px) {
    .context-column {
      display: none;
    }
    .public-shell {
      grid-template-columns: 220px minmax(0, 1fr);
    }
    .home-shell,
    .aligned-shell {
      grid-template-columns: 220px minmax(0, 1fr);
    }
  }
  @media (max-width: 760px) {
    .site-header,
    .site-header.scene-header {
      top: 8px;
      inset-inline: 8px;
      margin: 0;
      border-radius: 13px;
    }
    .mobile-menu {
      border-radius: 0 0 13px 13px;
      /* The floating music bar (z-index above the header) covers the bottom ~80px on phones;
         reserve that space so the last menu items can scroll above it. */
      padding-bottom: calc(96px + env(safe-area-inset-bottom));
    }
    .nav-inner {
      padding-inline: 10px;
      grid-template-columns: 1fr auto;
    }
    .public-shell {
      display: block;
      padding: 18px 13px 36px;
    }
    .profile-column {
      position: static;
      top: auto;
    }
    .footer-inner {
      padding-bottom: calc(110px + env(safe-area-inset-bottom));
    }
    .home-shell,
    .aligned-shell {
      padding-top: 18px;
      margin-top: 0;
    }
    .brand-profile-copy strong {
      font-size: 0.8125rem;
    }
    .footer-inner {
      flex-wrap: wrap;
      padding: 22px 16px calc(110px + env(safe-area-inset-bottom));
      gap: 12px;
    }
    .footer-inner nav a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
    .footer-signature {
      width: 100%;
    }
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
  @media (max-width: 760px) {
    .header-actions {
      right: 10px;
      gap: 2px;
    }
    .color-popover {
      right: 8px;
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
