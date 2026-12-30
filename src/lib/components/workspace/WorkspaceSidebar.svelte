<script lang="ts">
  import { onMount } from 'svelte';
  import { onElementError } from '$lib/actions/media-events';
  import { trapFocus } from '$lib/actions/trap-focus';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import { optimizedImage } from '$lib/theme/packs';
  import WorkspaceNav from './WorkspaceNav.svelte';
  import type { WorkspacePreferences } from './workspace-preferences.svelte';

  let { siteName, prefs }: { siteName: string; prefs: WorkspacePreferences } = $props();

  let ready = $state(false);
  let avatarFallback = $state(false);
  let drawer: HTMLDialogElement;
  let opener: HTMLButtonElement;

  const avatarSrc = $derived(
    avatarFallback ? '/images/makeine-anna.png' : optimizedImage(prefs.activePack.images.avatar, 40)
  );

  $effect(() => {
    void prefs.activePack.images.avatar;
    avatarFallback = false;
  });
  // The drawer button stays disabled until hydration can open the modal dialog.
  onMount(() => {
    ready = true;
  });

  function close() {
    if (drawer?.open) drawer.close();
    opener?.focus();
  }
  const closeDrawerOnNavigate = () => drawer?.open && close();
</script>

<header class="mobile-header">
  <a class="mobile-brand" href="/workspace">
    <img
      class="brand-avatar"
      src={avatarSrc}
      alt=""
      width="34"
      height="34"
      use:onElementError={() => (avatarFallback = true)}
    />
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
          use:onElementError={() => (avatarFallback = true)}
        />
      </span>
      <span class="brand-copy">
        <small>WORKSPACE</small>
        <strong>{siteName}</strong>
      </span>
    </a>
  </div>

  <div class="sidebar-scroll">
    <WorkspaceNav onnavigate={closeDrawerOnNavigate} />
  </div>

  <div class="sidebar-footer">
    <div class="theme-chip-mini">
      <span class="theme-dot" aria-hidden="true"></span>
      <span>{prefs.activePack.name}</span>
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
  aria-label="工作台导航"
  use:trapFocus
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
          use:onElementError={() => (avatarFallback = true)}
        />
        <strong>{siteName}</strong>
      </div>
      <button class="drawer-close" type="button" onclick={close} aria-label="关闭工作台导航">✕</button>
    </div>
    <div class="drawer-scroll">
      <WorkspaceNav onnavigate={closeDrawerOnNavigate} />
    </div>
    <div class="drawer-footer">
      <a class="public-link" href="/" target="_blank" rel="noopener noreferrer">
        <span>查看公开站</span><span aria-hidden="true">↗</span>
      </a>
      <form action="/logout" method="post"><button class="logout" type="submit">退出</button></form>
    </div>
  </div>
</dialog>

<style>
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

  .sidebar-scroll {
    flex: 1 1 auto;
    overflow-y: auto;
    margin: 10px -2px;
    padding: 0 2px;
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

  .mobile-header {
    display: none;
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
  }
</style>
