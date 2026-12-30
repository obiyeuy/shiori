<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import '$lib/components/ui/tokens.css';
  import { publicThemeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import { findPublicSection, type PublicNavContext } from '$lib/content/public-nav';
  import { publicLabels, type PublicDetailNavigation, type PublicRow } from '$lib/content/public';
  import { BUILTIN_THEME_PACKS, resolveThemePack, type ThemePack } from '$lib/theme/packs';
  import ClippingSidebar from './ClippingSidebar.svelte';
  import CategoryBar from './CategoryBar.svelte';
  import ContextSidebar from './ContextSidebar.svelte';
  import MusicPlayer from './MusicPlayer.svelte';
  import PersonalSpace from './PersonalSpace.svelte';
  import PublicFooter from './PublicFooter.svelte';
  import PublicHeader from './PublicHeader.svelte';
  import ReadingSidebar from './ReadingSidebar.svelte';
  import SceneBanner, { type Banner } from './SceneBanner.svelte';
  import { DEFAULT_PUBLIC_THEME, PublicPreferences, type PublicTheme } from './public-preferences.svelte';

  let {
    children,
    tools = false,
    hasPublicServices = false,
    isOwner = false,
    privateOrigin = false,
    publicTheme = DEFAULT_PUBLIC_THEME,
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
    privateOrigin?: boolean;
    publicTheme?: PublicTheme;
    siteName?: string;
    intro?: string;
    banner?: Banner | null;
    status?: { text: string; updatedAt: string | null } | null;
    socialLinks?: { label: string; url: string }[];
    contextKind?: 'home' | 'listing' | 'detail' | 'collection' | 'search' | 'static';
  } = $props();

  const prefs = new PublicPreferences();
  let scrollY = $state(0);
  let sceneThreshold = $state(500);
  let contentRegion: HTMLDivElement;
  let entryAnimation: Animation | undefined;

  const nav = $derived<PublicNavContext>({ isOwner, privateOrigin, hasTools: tools, hasPublicServices });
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
    resolveThemePack(themePacks, prefs.selectedPackId ?? studioData?.activePublicThemeId ?? 'makeine-summer')
  );
  const themeBanner = $derived({
    src: activePack.images.heroBanner,
    mobileSrc: activePack.images.heroBannerMobile,
    x: activePack.images.focusX,
    y: activePack.images.focusY,
    credit: activePack.images.credit,
    source: activePack.images.source
  });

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
  const sceneMode = $derived(!prefs.backdrop ? 'off' : home ? 'home' : detail ? 'detail' : 'section');
  const showScene = $derived(sceneMode !== 'off');
  const section = $derived(findPublicSection(page.url.pathname, nav));
  const sceneLabel = $derived(section?.label ?? (detail ? '内容详情' : '站点栏目'));
  const sceneIcon = $derived(section?.icon ?? 'more');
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

  /** Tracks where the banner artwork ends so the floating header turns opaque once content scrolls under it. */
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
  onMount(() => {
    prefs.hydrate(publicTheme, themePacks, allowVisitorSwitch);
    return () => entryAnimation?.cancel();
  });
</script>

<svelte:window bind:scrollY />
<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>
<a class="skip" href="#public-main">跳到主要内容</a>
<PublicHeader
  {siteName}
  {nav}
  {prefs}
  packs={allowVisitorSwitch ? themePacks : []}
  {activePack}
  scene={showScene}
  overScene={showScene && scrollY < sceneThreshold}
/>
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
  class:plain-background={!prefs.backdrop}
>
  <div class="profile-column">
    <PersonalSpace {siteName} {intro} {status} {socialLinks} portraitSrc={activePack.images.profileCard} />
    <div id="music-sidebar-slot"></div>
  </div>
  <div class="content-column">
    {#if !home}<CategoryBar path={page.url.pathname} {hasPublicServices} {isOwner} {privateOrigin} />{/if}
    <div class="route-content" id="public-main" tabindex="-1" bind:this={contentRegion}>{@render children()}</div>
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
<PublicFooter {siteName} {nav} />

<style>
  .public-shell,
  .skip {
    font-family: var(--font-display);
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
    padding: 0;
  }
  .content-column {
    min-width: 0;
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
  }
  @media (max-width: 960px) {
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
  @media (max-width: 767px) {
    .public-shell {
      display: block;
      padding: 18px 13px 36px;
    }
    .profile-column {
      position: static;
      top: auto;
    }
    .home-shell,
    .aligned-shell {
      padding-top: 18px;
      margin-top: 0;
    }
  }
</style>
