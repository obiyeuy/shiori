<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import '$lib/components/ui/tokens.css';
  import '$lib/components/workspace/workspace.css';
  import { themeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import {
    BUILTIN_THEME_PACKS,
    WORKSPACE_BACKDROP_OPTIONS,
    WORKSPACE_BACKDROP_STORAGE_KEY,
    WORKSPACE_THEME_STORAGE_KEY,
    optimizedImage,
    resolveThemePack,
    type ThemePack,
    type WorkspaceBackdropStrength
  } from '$lib/theme/packs';
  import type { LayoutData } from './$types';

  let { children, data }: { children: Snippet; data: LayoutData } = $props();
  let ready = $state(false);
  let drawer: HTMLDialogElement;
  let opener: HTMLButtonElement;
  let themePopoverEl: HTMLDivElement | undefined = $state();

  let theme = $state('system');
  let hue = $state(262);
  let fontSize = $state('normal');
  let themeOpen = $state(false);
  let backdropStrength = $state<WorkspaceBackdropStrength>('soft');
  let activePackId = $state('makeine-summer');
  let bgFallback = $state(false);
  let avatarFallback = $state(false);

  const packs = $derived<ThemePack[]>(data?.themeStudio?.packs?.length ? data.themeStudio.packs : BUILTIN_THEME_PACKS);
  const activePack = $derived(resolveThemePack(packs, activePackId));
  const bgSrc = $derived(
    bgFallback ? '/images/makeine-img_visual09.jpg' : optimizedImage(activePack.images.workspaceBg, 800)
  );
  const avatarSrc = $derived(
    avatarFallback ? '/images/makeine-anna.png' : optimizedImage(activePack.images.avatar, 40)
  );
  const siteName = $derived(data?.siteName ?? '个人综合站');

  $effect(() => {
    void activePack.images.workspaceBg;
    bgFallback = false;
  });
  $effect(() => {
    void activePack.images.avatar;
    avatarFallback = false;
  });

  const themeOptions = [
    { value: 'system', label: '跟随系统', icon: 'system' },
    { value: 'light', label: '浅色', icon: 'sun' },
    { value: 'dark', label: '深色', icon: 'moon' }
  ];
  const fontOptions = [
    { value: 'small', label: '小号' },
    { value: 'normal', label: '标准' },
    { value: 'large', label: '大号' }
  ];
  const themeIndex = $derived(
    Math.max(
      0,
      themeOptions.findIndex((item) => item.value === theme)
    )
  );
  const themeHint = $derived(
    '当前：' +
      themeOptions[themeIndex].label +
      '；点击切换为' +
      themeOptions[(themeIndex + 1) % themeOptions.length].label
  );

  const groups = [
    {
      label: '写作与发布',
      items: [
        ['/workspace', '概览', 'home'],
        ['/workspace/content', '内容库', 'articles'],
        ['/workspace/collections', '合集', 'resources'],
        ['/workspace/series', '系列', 'series'],
        ['/workspace/schedules', '定时排期', 'calendar']
      ]
    },
    {
      label: '资料与素材',
      items: [
        ['/workspace/clippings', '收藏库', 'bookmark'],
        ['/workspace/media', '图片库', 'image'],
        ['/workspace/tags', '标签', 'tags']
      ]
    },
    {
      label: '站点与主题',
      items: [
        ['/workspace/appearance', '外观与主题', 'palette'],
        ['/workspace/settings', '站点设置', 'settings'],
        ['/workspace/comments', '评论设置', 'moments'],
        ['/workspace/services', '服务入口', 'more']
      ]
    },
    {
      label: '系统与安全',
      items: [
        ['/workspace/security', '账号安全', 'shield'],
        ['/workspace/operations', '运行记录', 'activity'],
        ['/workspace/import-export', '导入与导出', 'transfer']
      ]
    }
  ] satisfies { label: string; items: [string, string, string][] }[];

  const currentTitle = $derived(
    groups.flatMap((group) => group.items).find(([href]) => isActive(href))?.[1] ?? '内容编辑'
  );

  function setTheme(value: string) {
    theme = value;
    document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem('theme', value);
    } catch {
      /* optional */
    }
  }
  function cycleTheme() {
    setTheme(themeOptions[(themeIndex + 1) % themeOptions.length].value);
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
  function setHue(value: number, persist = true) {
    hue = value;
    document.documentElement.style.setProperty('--palette-hue', String(value));
    if (!persist) return;
    try {
      localStorage.setItem('color-hue', String(value));
    } catch {
      /* optional */
    }
  }
  function setBackdropStrength(value: WorkspaceBackdropStrength) {
    backdropStrength = value;
    document.documentElement.dataset.workspaceBackdrop = value;
    try {
      localStorage.setItem(WORKSPACE_BACKDROP_STORAGE_KEY, value);
    } catch {
      /* optional */
    }
  }
  function selectThemePack(pack: ThemePack) {
    activePackId = pack.id;
    document.documentElement.dataset.color = pack.accent;
    // The pack's hue wins over an earlier manual hue; the slider can still override it afterwards.
    setHue(pack.hue, false);
    try {
      localStorage.removeItem('color-hue');
      localStorage.setItem(WORKSPACE_THEME_STORAGE_KEY, pack.id);
    } catch {
      /* optional */
    }
  }

  onMount(() => {
    ready = true;
    activePackId = data?.themeStudio?.activeWorkspaceThemeId ?? 'makeine-summer';
    backdropStrength = data?.themeStudio?.workspaceBackdrop ?? 'soft';
    try {
      const savedPack = localStorage.getItem(WORKSPACE_THEME_STORAGE_KEY);
      if (savedPack && packs.some((p) => p.id === savedPack)) {
        activePackId = savedPack;
      }
      const resolved = resolveThemePack(packs, activePackId);
      document.documentElement.dataset.color = resolved.accent;

      // Saved user choices win; otherwise the active pack supplies hue and light/dark mode.
      const savedTheme = localStorage.getItem('theme');
      theme = savedTheme && themeOptions.some((item) => item.value === savedTheme) ? savedTheme : resolved.mode;
      document.documentElement.dataset.theme = theme;
      const savedHue = localStorage.getItem('color-hue');
      setHue(savedHue && Number.isFinite(Number(savedHue)) ? Number(savedHue) : resolved.hue, false);
      const savedFont = localStorage.getItem('font-size');
      if (savedFont && fontOptions.some((item) => item.value === savedFont)) fontSize = savedFont;
      const savedBackdrop = localStorage.getItem(WORKSPACE_BACKDROP_STORAGE_KEY) as WorkspaceBackdropStrength | null;
      if (savedBackdrop && ['vivid', 'soft', 'minimal'].includes(savedBackdrop)) {
        backdropStrength = savedBackdrop;
      }
      document.documentElement.dataset.workspaceBackdrop = backdropStrength;
    } catch {
      /* optional */
    }
  });

  function isActive(href: string) {
    return href === '/workspace'
      ? page.url.pathname === href
      : page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  }
  function close() {
    if (drawer?.open) drawer.close();
    opener?.focus();
  }
  function handleWindowClick(event: MouseEvent) {
    if (themeOpen && themePopoverEl && !themePopoverEl.contains(event.target as Node)) {
      themeOpen = false;
    }
  }
</script>

<svelte:window
  onclick={handleWindowClick}
  onkeydown={(e) => {
    if (e.key === 'Escape' && themeOpen) themeOpen = false;
  }}
/>
<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>

<div class="workspace-shell" data-backdrop={backdropStrength}>
  <div class="workspace-atmosphere" aria-hidden="true">
    {#if backdropStrength !== 'minimal'}
      <img class="atmosphere-artwork" src={bgSrc} alt="" decoding="async" onerror={() => (bgFallback = true)} />
    {/if}
    <div class="atmosphere-veil"></div>
  </div>

  <a class="skip" href="#workspace-main">跳到工作台内容</a>

  <header class="mobile-header">
    <a class="mobile-brand" href="/workspace">
      <img class="brand-avatar" src={avatarSrc} alt="" width="34" height="34" onerror={() => (avatarFallback = true)} />
      <div class="mobile-title"><span>WORKSPACE</span><strong>{siteName}</strong></div>
    </a>
    <button
      class="menu-button"
      type="button"
      disabled={!ready}
      bind:this={opener}
      onclick={() => drawer.showModal()}
      aria-label="打开工作台导航"
    >
      <NavIcon name="more" /><span>菜单</span>
    </button>
  </header>

  {#snippet navigation()}
    <nav class="sidebar-nav" aria-label="工作台导航">
      {#each groups as group}
        <div class="nav-group">
          <p class="nav-label">{group.label}</p>
          {#each group.items as [href, label, icon]}
            <a
              class="nav-link"
              class:active={isActive(href)}
              {href}
              aria-current={isActive(href) ? 'page' : undefined}
              onclick={() => drawer?.open && close()}
            >
              <span class="nav-icon"><NavIcon name={icon} /></span>
              <span class="nav-text">{label}</span>
            </a>
          {/each}
        </div>
      {/each}
    </nav>
  {/snippet}

  <aside class="sidebar">
    <div class="sidebar-top">
      <a class="brand" href="/workspace">
        <span class="brand-avatar-wrap">
          <img
            class="brand-avatar"
            src={avatarSrc}
            alt=""
            width="40"
            height="40"
            onerror={() => (avatarFallback = true)}
          />
        </span>
        <span class="brand-copy">
          <small>WORKSPACE</small>
          <strong>{siteName}</strong>
        </span>
      </a>
      <a class="create-link" href="/workspace/content">
        <span class="create-plus" aria-hidden="true">＋</span>
        <span>新建内容</span>
      </a>
    </div>

    <div class="sidebar-scroll">
      {@render navigation()}
    </div>

    <div class="sidebar-footer">
      <div class="theme-chip-mini">
        <span class="theme-dot" aria-hidden="true"></span>
        <span>{activePack.name}</span>
      </div>
      <div class="sidebar-footer-actions">
        <a class="public-link" href="/" target="_blank" rel="noopener noreferrer">
          <span>公开站</span><span aria-hidden="true">↗</span>
        </a>
        <form action="/logout" method="post"><button class="logout" type="submit">退出</button></form>
      </div>
    </div>
  </aside>

  <dialog
    class="nav-drawer"
    bind:this={drawer}
    onclose={() => opener?.focus()}
    onclick={(event) => {
      if (event.target === drawer || (event.target as HTMLElement).closest('a')) close();
    }}
  >
    <div class="drawer-inner">
      <div class="drawer-head">
        <div class="drawer-brand">
          <img
            class="brand-avatar"
            src={avatarSrc}
            alt=""
            width="30"
            height="30"
            onerror={() => (avatarFallback = true)}
          />
          <strong>{siteName}</strong>
        </div>
        <button class="drawer-close" type="button" onclick={close} aria-label="关闭工作台导航">✕</button>
      </div>
      <div class="drawer-scroll">
        {@render navigation()}
      </div>
      <div class="drawer-footer">
        <a class="public-link" href="/" target="_blank" rel="noopener noreferrer">
          <span>查看公开站</span><span aria-hidden="true">↗</span>
        </a>
        <form action="/logout" method="post"><button class="logout" type="submit">退出</button></form>
      </div>
    </div>
  </dialog>

  <div class="workspace" id="workspace-main">
    <header class="command-bar">
      <div class="breadcrumb">
        <a class="crumb-root" href="/workspace">工作台</a>
        <span class="crumb-sep" aria-hidden="true">/</span>
        <strong class="crumb-current">{currentTitle}</strong>
      </div>

      <div class="command-actions">
        <div class="workspace-theme-menu" bind:this={themePopoverEl}>
          <button
            class="command-pill theme-trigger"
            type="button"
            aria-expanded={themeOpen}
            aria-controls="workspace-theme-popover"
            onclick={(e) => {
              e.stopPropagation();
              themeOpen = !themeOpen;
            }}
          >
            <span class="theme-swatch" aria-hidden="true"></span>
            <span>{activePack.name}</span>
            <NavIcon name="palette" />
          </button>

          {#if themeOpen}
            <div id="workspace-theme-popover" class="theme-popover" role="dialog" aria-label="切换工作台主题与外观">
              <div class="popover-head">
                <div>
                  <strong>二次元主题切换</strong>
                  <p>一键更换背景插画与主题配色</p>
                </div>
                <a href="/workspace/appearance" onclick={() => (themeOpen = false)}>自定义管理 →</a>
              </div>

              <div class="pack-grid">
                {#each packs as pack}
                  <button
                    type="button"
                    class="pack-card"
                    class:selected={pack.id === activePack.id}
                    aria-pressed={pack.id === activePack.id}
                    onclick={() => selectThemePack(pack)}
                  >
                    <span class="pack-thumb">
                      <img src={optimizedImage(pack.images.workspaceBg, 120)} alt="" loading="lazy" />
                    </span>
                    <span class="pack-meta">
                      <strong>{pack.name}</strong>
                      <small>{pack.tagline}</small>
                    </span>
                  </button>
                {/each}
              </div>

              <div class="popover-row">
                <span class="popover-label">背景氛围</span>
                <div class="segmented" role="group" aria-label="背景氛围强度">
                  {#each WORKSPACE_BACKDROP_OPTIONS as opt}
                    <button
                      type="button"
                      class:active={backdropStrength === opt.value}
                      onclick={() => setBackdropStrength(opt.value)}
                    >
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="popover-row">
                <span class="popover-label">明暗模式</span>
                <div class="segmented" role="group" aria-label="明暗模式">
                  {#each themeOptions as opt}
                    <button type="button" class:active={theme === opt.value} onclick={() => setTheme(opt.value)}>
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="popover-row">
                <span class="popover-label">文字大小</span>
                <div class="segmented" role="group" aria-label="文字大小">
                  {#each fontOptions as opt}
                    <button type="button" class:active={fontSize === opt.value} onclick={() => setFontSize(opt.value)}>
                      {opt.label}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="popover-hue">
                <div>
                  <label for="workspace-hue">微调主题色相</label>
                  <output>{hue}°</output>
                </div>
                <input
                  id="workspace-hue"
                  type="range"
                  min="0"
                  max="360"
                  step="1"
                  value={hue}
                  aria-label="主题色相"
                  oninput={(event) => setHue(Number(event.currentTarget.value))}
                />
              </div>
            </div>
          {/if}
        </div>

        <button
          class="command-pill icon-pill"
          type="button"
          aria-label={themeHint}
          title={themeHint}
          onclick={cycleTheme}
        >
          <NavIcon name={themeOptions[themeIndex].icon} />
        </button>

        <span class="private-badge"><i aria-hidden="true"></i>私人空间</span>
      </div>
    </header>

    <div class="workspace-content">
      {@render children()}
    </div>
  </div>
</div>

<style>
  :global(html) {
    scroll-padding-top: 88px;
  }

  .workspace-shell {
    --workspace-page-width: 1080px;
    --sidebar-width: 218px;
    position: relative;
    isolation: isolate;
    min-height: 100dvh;
    background: transparent;
    font-family: var(--font-display);
  }

  /* Soft, clean full-screen anime atmosphere layer (no grids, no diagonal clutter) */
  .workspace-atmosphere {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    overflow: hidden;
    background:
      radial-gradient(ellipse 68% 58% at 14% 12%, color-mix(in srgb, var(--primary) 16%, transparent), transparent 65%),
      radial-gradient(
        ellipse 62% 54% at 88% 84%,
        color-mix(in srgb, var(--soft-strong) 42%, transparent),
        transparent 65%
      ),
      var(--canvas);
  }

  .atmosphere-artwork {
    position: absolute;
    inset: -24px;
    width: calc(100% + 48px);
    height: calc(100% + 48px);
    object-fit: cover;
    object-position: center 26%;
    opacity: 0.42;
    filter: blur(8px) saturate(1.12);
    transform: scale(1.03);
    transition:
      opacity 0.35s ease,
      filter 0.35s ease;
  }

  .workspace-shell[data-backdrop='vivid'] .atmosphere-artwork {
    opacity: 0.56;
    filter: blur(3px) saturate(1.16);
  }

  .workspace-shell[data-backdrop='soft'] .atmosphere-artwork {
    opacity: 0.34;
    filter: blur(10px) saturate(1.08);
  }

  .atmosphere-veil {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      140deg,
      color-mix(in srgb, var(--canvas) 74%, transparent) 0%,
      color-mix(in srgb, var(--canvas) 58%, transparent) 48%,
      color-mix(in srgb, var(--canvas) 82%, transparent) 100%
    );
  }

  .workspace-shell[data-backdrop='vivid'] .atmosphere-veil {
    background: linear-gradient(
      140deg,
      color-mix(in srgb, var(--canvas) 58%, transparent) 0%,
      color-mix(in srgb, var(--canvas) 42%, transparent) 48%,
      color-mix(in srgb, var(--canvas) 66%, transparent) 100%
    );
  }

  /* Frosted-glass Sidebar */
  .sidebar {
    position: fixed;
    inset: 12px auto 12px 12px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: var(--sidebar-width);
    padding: 14px 10px 10px;
    border: 1px solid var(--glass-border);
    border-radius: 16px;
    background: var(--glass-bg-strong);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(24px) saturate(1.25);
    -webkit-backdrop-filter: blur(24px) saturate(1.25);
  }

  .sidebar-top {
    display: grid;
    gap: 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--glass-line);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 2px 4px;
    color: var(--text);
    text-decoration: none;
  }

  .brand-avatar-wrap {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    padding: 2px;
    border-radius: 11px;
    background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 35%, transparent));
  }

  .brand-avatar {
    display: block;
    width: 32px;
    height: 32px;
    border-radius: 9px;
    object-fit: cover;
    background: var(--surface);
  }

  .brand-copy {
    display: grid;
    gap: 1px;
    min-width: 0;
  }

  .brand-copy small,
  .mobile-title span {
    display: block;
    color: var(--primary);
    font: 600 10px/1.2 var(--font-mono);
    letter-spacing: 0.12em;
  }

  .brand-copy strong {
    display: block;
    font-size: 14.5px;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .create-link {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 35px;
    padding: 6px 12px;
    border-radius: 10px;
    background: var(--primary);
    color: var(--on-primary);
    font-weight: 700;
    font-size: 13px;
    text-decoration: none;
    box-shadow: 0 6px 16px -6px color-mix(in srgb, var(--primary) 72%, transparent);
    transition:
      transform 0.16s ease,
      box-shadow 0.16s ease,
      background-color 0.16s ease;
  }

  .create-link:hover {
    background: var(--focus);
    color: var(--on-primary);
    transform: translateY(-1px);
    box-shadow: 0 10px 20px -6px color-mix(in srgb, var(--primary) 78%, transparent);
  }

  .create-plus {
    font-size: 15px;
    line-height: 1;
  }

  .sidebar-scroll {
    flex: 1 1 auto;
    overflow-y: auto;
    margin: 10px -2px;
    padding: 0 2px;
  }

  .sidebar-nav {
    display: grid;
    gap: 12px;
  }

  .nav-group {
    display: grid;
    gap: 2px;
  }

  .nav-label {
    margin: 0 8px 3px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    opacity: 0.85;
  }

  .nav-link {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding: 5px 9px;
    border-radius: 9px;
    color: var(--muted);
    text-decoration: none;
    font-size: 13px;
    font-weight: 500;
    transition:
      background-color 0.16s ease,
      color 0.16s ease;
  }

  .nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    opacity: 0.82;
  }

  .nav-link:hover {
    background: var(--soft);
    color: var(--text);
  }

  .nav-link.active {
    background: var(--primary-soft);
    color: var(--focus);
    font-weight: 700;
  }

  .nav-link.active::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 7px;
    bottom: 7px;
    width: 3px;
    border-radius: 99px;
    background: var(--primary);
  }

  .nav-link.active .nav-icon {
    opacity: 1;
    color: var(--primary);
  }

  .sidebar-footer {
    display: grid;
    gap: 7px;
    padding-top: 10px;
    border-top: 1px solid var(--glass-line);
  }

  .theme-chip-mini {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 8px;
    border-radius: 8px;
    background: var(--glass-bg-subtle);
    color: var(--muted);
    font-size: 11.5px;
  }

  .theme-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--primary);
    box-shadow: 0 0 0 2px var(--primary-soft);
  }

  .sidebar-footer-actions {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px;
    align-items: center;
  }

  .public-link {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    min-height: 30px;
    padding: 4px 8px;
    border-radius: 8px;
    color: var(--text);
    text-decoration: none;
    font-size: 12.5px;
    font-weight: 500;
  }

  .public-link:hover {
    background: var(--soft);
    color: var(--focus);
  }

  .logout {
    min-height: 30px;
    padding: 4px 8px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 12.5px;
  }

  .logout:hover {
    background: var(--error-soft);
    color: var(--error);
  }

  /* Main Workspace Column */
  .workspace {
    position: relative;
    z-index: 1;
    min-height: 100dvh;
    margin-left: calc(var(--sidebar-width) + 22px);
    padding: 12px clamp(16px, 2.5vw, 32px) 48px;
    background: transparent;
  }

  /* Floating Frosted Command Bar */
  .command-bar {
    position: sticky;
    top: 12px;
    z-index: 15;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    max-width: var(--workspace-page-width);
    min-height: 46px;
    margin: 0 auto 18px;
    padding: 6px 12px 6px 16px;
    border: 1px solid var(--glass-border);
    border-radius: 14px;
    background: var(--glass-bg-strong);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(22px) saturate(1.2);
    -webkit-backdrop-filter: blur(22px) saturate(1.2);
  }

  .breadcrumb {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    font-size: 13px;
  }

  .crumb-root {
    color: var(--muted);
    text-decoration: none;
  }

  .crumb-root:hover {
    color: var(--primary);
  }

  .crumb-sep {
    color: var(--border);
  }

  .crumb-current {
    color: var(--text);
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .command-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .command-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 4px 10px;
    border: 1px solid var(--glass-line);
    border-radius: 9px;
    background: var(--glass-bg-subtle);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
  }

  .command-pill:hover,
  .command-pill[aria-expanded='true'] {
    background: var(--primary-soft);
    border-color: color-mix(in srgb, var(--primary) 34%, transparent);
    color: var(--focus);
  }

  .icon-pill {
    padding-inline: 8px;
  }

  .theme-swatch {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--primary);
    box-shadow: 0 0 0 2px var(--primary-soft);
  }

  .private-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    background: var(--success-soft);
    color: var(--success);
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
  }

  .private-badge i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--success);
  }

  /* One-Click Theme Switcher Popover */
  .workspace-theme-menu {
    position: relative;
  }

  .theme-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 10px);
    z-index: 40;
    width: min(370px, calc(100vw - 32px));
    padding: 16px;
    border: 1px solid var(--glass-border);
    border-radius: 20px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
    color: var(--text);
    display: grid;
    gap: 14px;
  }

  .popover-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .popover-head strong {
    display: block;
    font-size: 0.94rem;
  }

  .popover-head p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.76rem;
  }

  .popover-head a {
    font-size: 0.76rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .pack-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    max-height: 224px;
    overflow-y: auto;
  }

  .pack-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    padding: 6px;
    border: 1.5px solid var(--line);
    border-radius: 13px;
    background: var(--canvas);
    text-align: left;
    overflow: hidden;
  }

  .pack-card:hover {
    border-color: var(--primary);
    background: var(--soft);
  }

  .pack-card.selected {
    border-color: var(--primary);
    background: var(--primary-soft);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 18%, transparent);
  }

  .pack-thumb {
    display: block;
    width: 100%;
    height: 74px;
    flex-shrink: 0;
    border-radius: 8px;
    overflow: hidden;
    background: var(--soft);
  }

  .pack-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .pack-meta {
    display: grid;
    gap: 1px;
    padding: 0 2px 2px;
  }

  .pack-meta strong {
    font-size: 0.8rem;
    line-height: 1.3;
  }

  .pack-meta small {
    font-size: 0.68rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .popover-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .popover-label {
    font-size: 0.78rem;
    color: var(--muted);
    white-space: nowrap;
  }

  .segmented {
    display: inline-flex;
    padding: 3px;
    border-radius: 11px;
    background: var(--soft);
    gap: 2px;
  }

  .segmented button {
    min-height: 30px;
    padding: 4px 10px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 500;
  }

  .segmented button:hover {
    color: var(--text);
    background: transparent;
  }

  .segmented button.active {
    background: var(--surface-raised);
    color: var(--focus);
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  }

  .popover-hue {
    display: grid;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }

  .popover-hue > div {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .popover-hue label {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }

  .popover-hue output {
    font: 600 0.74rem/1 var(--font-mono);
    color: var(--primary);
  }

  .popover-hue input {
    width: 100%;
    height: 12px;
    min-height: 12px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }

  .popover-hue input::-webkit-slider-thumb {
    appearance: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid var(--primary);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  }

  /* Workspace Page Typography & Compact Scale (crisp studio density) */
  .workspace :global(main) {
    max-width: 1120px;
    margin: 0 auto;
    overflow-wrap: anywhere;
    font-size: 13.5px;
    line-height: 1.55;
  }

  .workspace :global(main.workspace-page) {
    max-width: var(--workspace-page-width) !important;
  }

  .workspace :global(.workspace-page-heading) {
    margin: 0 0 16px;
    padding: 0 0 12px;
    border-bottom: 1px solid var(--glass-line);
  }

  .workspace :global(.workspace-page-heading .workspace-eyebrow) {
    margin: 0 0 4px;
    color: var(--primary);
    font: 700 10.5px/1.2 var(--font-mono);
    letter-spacing: 0.13em;
  }

  .workspace :global(.workspace-page-heading h1) {
    margin: 0 0 4px;
    letter-spacing: 0;
  }

  .workspace :global(.workspace-page-heading p:not(.workspace-eyebrow)) {
    margin: 0;
    color: var(--muted);
    font-size: 13px;
    line-height: 1.55;
  }

  .workspace :global(main h1) {
    font-size: clamp(20px, 2vw, 24px) !important;
    line-height: 1.28;
  }

  .workspace :global(main h2) {
    font-size: 15.5px !important;
    line-height: 1.35;
  }

  .workspace :global(main h3) {
    font-size: 14.5px !important;
    line-height: 1.4;
  }

  .workspace :global(main p),
  .workspace :global(main li),
  .workspace :global(main label),
  .workspace :global(main input),
  .workspace :global(main select),
  .workspace :global(main textarea),
  .workspace :global(main button) {
    font-size: 13.5px;
  }

  .workspace :global(main button),
  .workspace :global(main input),
  .workspace :global(main select),
  .workspace :global(main textarea),
  .workspace :global(main summary) {
    min-height: 34px;
    padding-block: 5px;
    border-radius: 9px;
  }

  .workspace :global(main input[type='checkbox']) {
    min-height: 16px;
    min-width: 16px;
    padding: 0;
  }

  .workspace :global(main input[type='search']) {
    appearance: none;
  }

  .workspace :global(main small) {
    font-size: 12px;
  }

  .mobile-header {
    display: none;
  }

  .skip {
    position: absolute;
    left: 16px;
    top: 12px;
    z-index: 50;
    transform: translateY(-200%);
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--surface-raised);
    color: var(--text);
    box-shadow: var(--shadow-md);
  }
  .skip:focus {
    transform: none;
  }

  .nav-drawer {
    inset: 0 auto 0 0;
    margin: 0;
    width: min(264px, 82vw);
    height: 100dvh;
    max-height: none;
    padding: 0;
    border: 0;
    border-right: 1px solid var(--glass-border);
    background: var(--glass-bg-strong);
    backdrop-filter: blur(24px) saturate(1.2);
    -webkit-backdrop-filter: blur(24px) saturate(1.2);
    color: var(--text);
    box-shadow: var(--shadow-md);
  }

  .nav-drawer::backdrop {
    background: rgba(16, 15, 26, 0.42);
    backdrop-filter: blur(4px);
    cursor: pointer;
  }

  .drawer-inner {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding: 14px 12px 12px;
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 0 4px 12px;
    border-bottom: 1px solid var(--glass-line);
    flex-shrink: 0;
  }

  .drawer-brand {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }

  .drawer-head strong {
    font-size: 14.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .drawer-close {
    display: inline-grid;
    place-items: center;
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 14px;
  }

  .drawer-close:hover {
    background: var(--soft);
    color: var(--text);
  }

  .drawer-scroll {
    flex: 1 1 auto;
    overflow-y: auto;
    margin: 10px -2px;
    padding: 0 2px;
  }

  .drawer-footer {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 6px;
    align-items: center;
    padding-top: 10px;
    border-top: 1px solid var(--glass-line);
    flex-shrink: 0;
  }

  @media (max-width: 960px) {
    .sidebar {
      display: none;
    }

    .mobile-header {
      position: sticky;
      top: 0;
      z-index: 25;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      background: var(--glass-bg-strong);
      border-bottom: 1px solid var(--glass-border);
      backdrop-filter: blur(20px);
    }

    .mobile-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--text);
      text-decoration: none;
    }

    .mobile-title {
      display: grid;
      gap: 1px;
    }

    .mobile-title strong {
      font-size: 0.95rem;
    }

    .menu-button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 38px;
      padding: 6px 12px;
      border-radius: 11px;
      background: var(--primary-soft);
      border-color: color-mix(in srgb, var(--primary) 26%, transparent);
      color: var(--focus);
      font-weight: 700;
      font-size: 0.85rem;
    }

    .workspace {
      margin-left: 0;
      padding: 14px 16px 56px;
    }

    .command-bar {
      top: 66px;
      margin-bottom: 18px;
      padding: 8px 12px;
    }

    .private-badge {
      display: none;
    }
  }

  @media (max-width: 560px) {
    .command-bar {
      border-radius: 14px;
    }
    .crumb-root,
    .crumb-sep {
      display: none;
    }
    .pack-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
