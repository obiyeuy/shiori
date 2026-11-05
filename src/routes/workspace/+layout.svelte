<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import '$lib/components/ui/tokens.css';
  import '$lib/components/workspace/workspace.css';
  import { themeBootstrap } from '$lib/components/ui/theme-bootstrap';

  let { children }: { children: Snippet } = $props();
  let ready = $state(false);
  let drawer: HTMLDialogElement;
  let opener: HTMLButtonElement;
  let theme = $state('system');
  let hue = $state(275);
  let fontSize = $state('normal');
  let colorOpen = $state(false);

  const themeOptions = [
    { value: 'system', label: '跟随系统' },
    { value: 'light', label: '浅色' },
    { value: 'dark', label: '深色' }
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
  const fontIndex = $derived(
    Math.max(
      0,
      fontOptions.findIndex((item) => item.value === fontSize)
    )
  );
  const themeHint = $derived(
    '当前：' +
      themeOptions[themeIndex].label +
      '；点击切换为' +
      themeOptions[(themeIndex + 1) % themeOptions.length].label
  );
  const fontHint = $derived(
    '字号：' + fontOptions[fontIndex].label + '；点击切换为' + fontOptions[(fontIndex + 1) % fontOptions.length].label
  );

  const groups = [
    {
      label: '写作',
      items: [
        ['/workspace', '概览', 'home'],
        ['/workspace/content', '内容', 'articles'],
        ['/workspace/collections', '合集', 'resources'],
        ['/workspace/series', '系列', 'series'],
        ['/workspace/schedules', '排期', 'calendar']
      ]
    },
    {
      label: '资料',
      items: [
        ['/workspace/media', '图片库', 'image'],
        ['/workspace/tags', '标签', 'tags']
      ]
    },
    {
      label: '站点',
      items: [
        ['/workspace/comments', '评论设置', 'moments'],
        ['/workspace/settings', '站点设置', 'settings'],
        ['/workspace/appearance', '公开外观', 'palette'],
        ['/workspace/services', '服务入口', 'more']
      ]
    },
    {
      label: '系统',
      items: [
        ['/workspace/security', '账号安全', 'shield'],
        ['/workspace/operations', '运行记录', 'activity'],
        ['/workspace/import-export', '导入与导出', 'transfer']
      ]
    }
  ] satisfies { label: string; items: [string, string, string][] }[];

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
  function cycleFont() {
    setFontSize(fontOptions[(fontIndex + 1) % fontOptions.length].value);
  }
  function setHue(value: number) {
    hue = value;
    document.documentElement.style.setProperty('--palette-hue', String(value));
    try {
      localStorage.setItem('color-hue', String(value));
    } catch {
      /* optional */
    }
  }
  onMount(() => {
    ready = true;
    try {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme && themeOptions.some((item) => item.value === savedTheme)) theme = savedTheme;
      const savedHue = localStorage.getItem('color-hue');
      if (savedHue && Number.isFinite(Number(savedHue))) hue = Number(savedHue);
      const savedFont = localStorage.getItem('font-size');
      if (savedFont && fontOptions.some((item) => item.value === savedFont)) fontSize = savedFont;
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
</script>

<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>

<div class="workspace-shell">
  <div class="workspace-atmosphere" aria-hidden="true"></div>
  <a class="skip" href="#workspace-main">跳到工作台内容</a>

  <header class="mobile-header">
    <div class="brand-mark" aria-hidden="true">P</div>
    <div class="mobile-title"><span>WORKSPACE</span><strong>个人综合站</strong></div>
    <button
      class="menu-button"
      disabled={!ready}
      bind:this={opener}
      onclick={() => drawer.showModal()}
      aria-label="打开工作台导航">菜单</button
    >
  </header>

  {#snippet navigation()}
    <nav aria-label="工作台导航">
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
              <NavIcon name={icon} /><span>{label}</span>
            </a>
          {/each}
        </div>
      {/each}
    </nav>
  {/snippet}

  <aside class="sidebar">
    <div class="sidebar-top">
      <a class="brand" href="/workspace">
        <span class="brand-mark" aria-hidden="true">P</span>
        <span><small>WORKSPACE</small><strong>个人综合站</strong></span>
      </a>
      <a class="create-link" href="/workspace/content"><span aria-hidden="true">＋</span> 新建内容</a>
    </div>
    {@render navigation()}
    <div class="sidebar-footer">
      <small class="workspace-note">编辑与发布 · 私人空间</small>
      <a class="public-link" href="/" target="_blank" rel="noopener noreferrer"
        ><span>查看公开站</span><span aria-hidden="true">↗</span></a
      >
      <form action="/logout" method="post"><button class="logout">退出登录</button></form>
    </div>
  </aside>

  <dialog
    class="nav-drawer"
    bind:this={drawer}
    onclose={() => opener?.focus()}
    onclick={(event) => {
      if ((event.target as HTMLElement).closest('a')) close();
    }}
  >
    <div class="drawer-head">
      <strong>个人综合站</strong><button onclick={close} aria-label="关闭工作台导航">关闭</button>
    </div>
    {@render navigation()}
    <div class="drawer-footer">
      <small class="workspace-note">编辑与发布 · 私人空间</small><a href="/" target="_blank" rel="noopener noreferrer"
        >查看公开站 ↗</a
      >
      <form action="/logout" method="post"><button>退出登录</button></form>
    </div>
  </dialog>

  <div class="workspace" id="workspace-main">
    <div class="command-bar">
      <span
        ><strong>工作台</strong><span aria-hidden="true">/</span>
        {groups.flatMap((group) => group.items).find(([href]) => isActive(href))?.[1] ?? '内容编辑'}</span
      >
      <div class="command-actions">
        <div class="workspace-preferences" aria-label="工作台外观设置">
          <button class="workspace-control" type="button" aria-label={fontHint} title={fontHint} onclick={cycleFont}
            >字号：{fontOptions[fontIndex].label}</button
          ><button class="workspace-control" type="button" aria-label={themeHint} title={themeHint} onclick={cycleTheme}
            >当前：{themeOptions[themeIndex].label}</button
          >
          <div class="workspace-color">
            <button
              class="workspace-control"
              type="button"
              aria-expanded={colorOpen}
              aria-controls="workspace-color-picker"
              onclick={() => (colorOpen = !colorOpen)}>主题颜色</button
            >{#if colorOpen}<div
                id="workspace-color-picker"
                class="workspace-color-popover"
                role="dialog"
                aria-label="主题颜色"
              >
                <div><label for="workspace-hue">主题颜色</label><output>{hue}°</output></div>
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
              </div>{/if}
          </div>
        </div>
        <span class="private-badge"><i aria-hidden="true"></i> 私人空间</span>
      </div>
    </div>
    {@render children()}
  </div>
</div>

<style>
  :global(html) {
    scroll-padding-top: 80px;
  }
  .workspace-shell {
    --workspace-page-width: 1100px;
    --canvas: oklch(95% 0.035 var(--palette-hue));
    --surface: oklch(92% 0.05 var(--palette-hue));
    --surface-raised: oklch(98% 0.018 var(--palette-hue));
    --soft: oklch(88% 0.085 var(--palette-hue));
    --soft-strong: oklch(78% 0.12 var(--palette-hue));
    --line: oklch(82% 0.05 var(--palette-hue));
    --border: oklch(68% 0.08 var(--palette-hue));
    --text: oklch(28% 0.03 var(--palette-hue));
    --muted: oklch(48% 0.04 var(--palette-hue));
    --workspace-muted: var(--muted);
    --workspace-text: var(--text);
    --workspace-line: var(--line);
    --warning: #825b13;
    --success: #28734c;
    --shadow-md: 0 12px 32px color-mix(in srgb, var(--text) 14%, transparent);
    position: relative;
    isolation: isolate;
    min-height: 100dvh;
    overflow: hidden;
    background: var(--canvas);
    font-family: var(--font-display);
  }
  :global(html[data-theme='dark']) .workspace-shell {
    --canvas: oklch(21% 0.035 var(--palette-hue));
    --surface: oklch(27% 0.05 var(--palette-hue));
    --surface-raised: oklch(30% 0.04 var(--palette-hue));
    --soft: oklch(36% 0.085 var(--palette-hue));
    --soft-strong: oklch(46% 0.12 var(--palette-hue));
    --line: oklch(42% 0.05 var(--palette-hue));
    --border: oklch(58% 0.08 var(--palette-hue));
    --text: oklch(94% 0.025 var(--palette-hue));
    --muted: oklch(76% 0.04 var(--palette-hue));
    --warning: #e5c17b;
    --success: #81cba1;
    --shadow-md: 0 12px 32px #0005;
  }
  @media (prefers-color-scheme: dark) {
    :global(html:not([data-theme='light'])) .workspace-shell {
      --canvas: oklch(21% 0.035 var(--palette-hue));
      --surface: oklch(27% 0.05 var(--palette-hue));
      --surface-raised: oklch(30% 0.04 var(--palette-hue));
      --soft: oklch(36% 0.085 var(--palette-hue));
      --soft-strong: oklch(46% 0.12 var(--palette-hue));
      --line: oklch(42% 0.05 var(--palette-hue));
      --border: oklch(58% 0.08 var(--palette-hue));
      --text: oklch(94% 0.025 var(--palette-hue));
      --muted: oklch(76% 0.04 var(--palette-hue));
      --warning: #e5c17b;
      --success: #81cba1;
      --shadow-md: 0 12px 32px #0005;
    }
  }
  .workspace-atmosphere {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    overflow: hidden;
    background:
      radial-gradient(ellipse at 15% 18%, color-mix(in srgb, var(--primary) 22%, transparent), transparent 32%),
      radial-gradient(ellipse at 90% 72%, color-mix(in srgb, var(--soft-strong) 62%, transparent), transparent 36%),
      radial-gradient(circle at 62% 12%, color-mix(in srgb, var(--warning) 12%, transparent), transparent 24%),
      var(--canvas);
  }
  .workspace-atmosphere::before {
    content: '';
    position: absolute;
    inset: -7%;
    background:
      linear-gradient(
        115deg,
        color-mix(in srgb, var(--canvas) 44%, transparent),
        color-mix(in srgb, var(--canvas) 12%, transparent)
      ),
      url('/images/makeine-img_visual09.jpg') center 30% / cover;
    opacity: 0.32;
    filter: saturate(1.18) contrast(0.96) blur(0.4px);
    mix-blend-mode: multiply;
    mask-image: linear-gradient(120deg, transparent 0%, black 14%, black 84%, transparent 100%);
  }
  .workspace-atmosphere::after {
    content: '';
    position: absolute;
    inset: 0;
    opacity: 0.42;
    background-image:
      radial-gradient(
        circle at 18% 24%,
        color-mix(in srgb, var(--surface-raised) 40%, transparent) 0 1px,
        transparent 1.5px
      ),
      linear-gradient(
        120deg,
        transparent 0 17%,
        color-mix(in srgb, var(--primary) 11%, transparent) 17.1% 17.25%,
        transparent 17.4% 100%
      ),
      linear-gradient(color-mix(in srgb, var(--primary) 9%, transparent) 1px, transparent 1px),
      linear-gradient(90deg, color-mix(in srgb, var(--primary) 7%, transparent) 1px, transparent 1px);
    background-size:
      26px 26px,
      100% 100%,
      34px 34px,
      34px 34px;
    mask-image: linear-gradient(135deg, black 0 58%, transparent 92%);
  }
  .command-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    max-width: var(--workspace-page-width);
    min-height: 76px;
    margin: 0 auto 28px;
    color: var(--muted);
    font-size: 0.72rem;
  }
  .command-bar > span:first-child span {
    margin-inline: 10px;
    color: var(--border);
  }
  .command-bar strong {
    color: var(--text);
    font-weight: 700;
  }
  .command-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .private-badge {
    display: flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
    font-size: 0.68rem;
  }
  .private-badge i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--success);
  }
  .workspace-preferences {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .workspace-control {
    min-height: 44px;
    padding: 6px 9px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--muted);
    font-size: 0.64rem;
    white-space: nowrap;
  }
  .workspace-control:hover,
  .workspace-control[aria-expanded='true'] {
    background: var(--soft);
    border-color: var(--line);
    color: var(--text);
  }
  .workspace-color {
    position: relative;
  }
  .workspace-color-popover {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    z-index: 5;
    width: 220px;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
    color: var(--text);
  }
  .workspace-color-popover > div {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 9px;
  }
  .workspace-color-popover label {
    margin: 0;
    font-size: 0.72rem;
  }
  .workspace-color-popover output {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .workspace-color-popover input {
    width: 100%;
    height: 14px;
    min-height: 14px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }
  .workspace-color-popover input::-webkit-slider-thumb {
    appearance: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--surface-raised);
    border: 3px solid var(--primary);
  }
  .sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: 224px;
    padding: 24px 14px 18px;
    background: color-mix(in srgb, var(--surface-raised) 88%, var(--primary) 12%);
    border-right: 1px solid var(--workspace-line);
    overflow: auto;
  }
  .sidebar-top {
    display: grid;
    gap: 20px;
    margin-bottom: 26px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--text);
    text-decoration: none;
    padding: 2px 8px;
  }
  .brand-mark {
    display: grid;
    place-items: center;
    flex: 0 0 auto;
    width: 38px;
    height: 38px;
    border-radius: var(--radius-sm);
    background: var(--workspace-text);
    color: var(--on-primary);
    font: 600 1rem/1 var(--font-accent);
    letter-spacing: -0.04em;
  }
  .brand small,
  .mobile-title span {
    display: block;
    color: var(--workspace-muted);
    font: 600 0.62rem/1.2 var(--font-mono);
    letter-spacing: 0.14em;
  }
  .brand strong {
    display: block;
    margin-top: 3px;
    font-size: 0.96rem;
    line-height: 1.2;
  }
  .create-link {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 10px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-raised);
    color: var(--focus);
    font-weight: 700;
    font-size: 0.82rem;
    text-decoration: none;
  }
  .create-link:hover {
    background: var(--soft);
    border-color: var(--primary);
  }
  .create-link span {
    font-size: 1.3rem;
    line-height: 1;
  }
  nav {
    display: grid;
    gap: 16px;
  }
  .nav-group {
    display: grid;
    gap: 4px;
  }
  .nav-label {
    margin: 0 10px 5px;
    color: var(--muted);
    font: 400 0.67rem/1.2 var(--font-display);
    letter-spacing: 0.06em;
  }
  .nav-link {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 8px 12px;
    border-radius: 7px;
    color: var(--muted);
    text-decoration: none;
    font-weight: 400;
    font-size: 0.8rem;
    transition:
      background 0.18s ease,
      color 0.18s ease;
  }
  .nav-link:hover {
    background: var(--soft);
    color: var(--text);
  }
  .nav-link.active {
    background: var(--soft);
    color: var(--focus);
    font-weight: 700;
  }
  .sidebar-footer {
    display: grid;
    gap: 8px;
    margin-top: auto;
    padding-top: 22px;
    border-top: 1px solid var(--line);
  }
  .workspace-note {
    padding: 0 12px;
    color: var(--muted);
    font-size: 0.7rem;
    letter-spacing: 0.02em;
  }
  .public-link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 42px;
    padding: 9px 12px;
    color: var(--muted);
    text-decoration: none;
    font-size: 0.8rem;
  }
  .public-link:hover {
    color: var(--focus);
  }
  .logout {
    width: 100%;
    border-color: transparent;
    background: transparent;
    color: var(--muted);
    text-align: left;
    font-size: 0.8rem;
  }
  .logout:hover {
    background: color-mix(in srgb, var(--error) 9%, transparent);
    color: var(--error);
  }
  .workspace {
    position: relative;
    z-index: 1;
    min-height: 100dvh;
    margin-left: 224px;
    padding: 0 clamp(24px, 3.5vw, 52px) 64px;
    background: transparent;
  }
  .workspace :global(main) {
    max-width: 1220px;
    margin: 0 auto;
    overflow-wrap: anywhere;
  }
  .workspace :global(main.workspace-page) {
    max-width: var(--workspace-page-width) !important;
  }
  .workspace :global(.workspace-page-heading) {
    margin: 0 0 28px;
    padding: 0 0 24px;
    border-bottom: 1px solid var(--line);
  }
  .workspace :global(.workspace-page-heading .workspace-eyebrow) {
    margin: 0 0 16px;
    color: var(--primary);
    font:
      700 0.7rem/1.2 'JetBrains Mono',
      monospace;
    letter-spacing: 0.14em;
  }
  .workspace :global(.workspace-page-heading h1) {
    margin: 0 0 10px;
    letter-spacing: 0;
  }
  .workspace :global(.workspace-page-heading p:not(.workspace-eyebrow)) {
    margin: 0;
    color: var(--muted);
    line-height: 1.7;
  }

  .workspace :global(main h1) {
    font-size: clamp(1.55rem, 2.8vw, 2.15rem) !important;
    line-height: 1.25;
  }
  .workspace :global(main h2) {
    font-size: 1.08rem !important;
    line-height: 1.35;
  }
  .workspace :global(main h3) {
    font-size: 1rem !important;
    line-height: 1.4;
  }
  .workspace :global(main p),
  .workspace :global(main li),
  .workspace :global(main label),
  .workspace :global(main input),
  .workspace :global(main select),
  .workspace :global(main textarea),
  .workspace :global(main button) {
    font-size: 0.82rem;
  }
  .workspace :global(main button),
  .workspace :global(main input),
  .workspace :global(main select),
  .workspace :global(main textarea),
  .workspace :global(main summary) {
    min-height: 44px;
  }
  .workspace :global(main input[type='search']) {
    appearance: none;
  }
  .workspace :global(main a:focus-visible),
  .workspace :global(main button:focus-visible),
  .workspace :global(main input:focus-visible),
  .workspace :global(main select:focus-visible),
  .workspace :global(main textarea:focus-visible),
  .workspace :global(main summary:focus-visible),
  .nav-link:focus-visible,
  .create-link:focus-visible,
  .menu-button:focus-visible,
  .workspace-control:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 3px;
  }
  .workspace :global(main small) {
    font-size: 0.7rem;
  }
  .workspace :global(main) {
    font-size: 0.86rem;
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
    border-radius: 10px;
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-md);
  }
  .skip:focus {
    transform: none;
  }
  .nav-drawer {
    inset: 0 auto 0 0;
    margin: 0;
    width: min(340px, 92vw);
    height: 100dvh;
    max-height: none;
    padding: 24px;
    border: 0;
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-md);
  }
  .nav-drawer::backdrop {
    background: rgba(20, 15, 30, 0.52);
  }
  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 28px;
  }
  .drawer-head strong {
    font-size: 1.1rem;
  }
  .drawer-head button {
    min-height: 44px;
    background: transparent;
  }
  .drawer-footer {
    display: grid;
    gap: 10px;
    margin-top: 28px;
    padding-top: 20px;
    border-top: 1px solid var(--line);
  }
  .drawer-footer a {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 8px 12px;
  }
  .drawer-footer button {
    width: 100%;
    text-align: left;
    background: transparent;
  }
  @media (max-width: 899px) {
    .sidebar {
      display: none;
    }
    .mobile-header {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 18px;
      background: var(--surface-raised);
      border-bottom: 1px solid var(--line);
    }
    .mobile-header .brand-mark {
      width: 34px;
      height: 34px;
      border-radius: 8px;
    }
    .mobile-title {
      display: grid;
      gap: 2px;
      margin-right: auto;
    }
    .mobile-title strong {
      font-size: 0.98rem;
    }
    .menu-button {
      min-height: 42px;
      padding-inline: 14px;
      background: var(--soft);
      border-color: var(--soft-strong);
      font-weight: 700;
    }
    .workspace {
      margin-left: 0;
      padding: 0 24px 56px;
    }
    .command-bar {
      flex-wrap: wrap;
      align-items: center;
      min-height: 60px;
      margin-bottom: 20px;
      padding-block: 10px;
    }
    .command-actions {
      gap: 5px;
    }
    .workspace-preferences {
      gap: 2px;
    }
    .workspace-control {
      padding-inline: 6px;
      font-size: 0.64rem;
    }
    .private-badge {
      display: none;
    }
  }
  @media (max-width: 600px) {
    .workspace {
      padding: 0 16px 48px;
    }
    .nav-drawer {
      padding: 20px;
    }
    .mobile-header {
      padding-inline: 14px;
    }
    .command-bar {
      gap: 4px;
      padding-top: 12px;
    }
    .command-bar > span:first-child {
      display: none;
    }
    .command-actions {
      width: 100%;
      justify-content: flex-end;
    }
    .workspace-preferences {
      justify-content: space-between;
      width: 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .nav-link {
      transition: none;
    }
    .nav-link:hover {
      transform: none;
    }
  }
</style>
