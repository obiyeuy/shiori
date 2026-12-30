<script lang="ts">
  import { onMount } from 'svelte';
  import { onElementError } from '$lib/actions/media-events';
  import { page } from '$app/state';
  import type { Snippet } from 'svelte';
  import '$lib/components/ui/tokens.css';
  import '$lib/components/workspace/workspace.css';
  import { themeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import WorkspaceSidebar from '$lib/components/workspace/WorkspaceSidebar.svelte';
  import WorkspaceThemeDialog from '$lib/components/workspace/WorkspaceThemeDialog.svelte';
  import { workspaceTitle } from '$lib/components/workspace/workspace-nav';
  import { WorkspacePreferences } from '$lib/components/workspace/workspace-preferences.svelte';
  import { BUILTIN_THEME_PACKS, optimizedImage } from '$lib/theme/packs';
  import type { LayoutData } from './$types';

  let { children, data }: { children: Snippet; data: LayoutData } = $props();
  let bgFallback = $state(false);

  const prefs = new WorkspacePreferences(() =>
    data?.themeStudio?.packs?.length ? data.themeStudio.packs : BUILTIN_THEME_PACKS
  );
  const bgSrc = $derived(
    bgFallback ? '/images/makeine-img_visual09.jpg' : optimizedImage(prefs.activePack.images.workspaceBg, 800)
  );
  const siteName = $derived(data?.siteName ?? '个人综合站');
  const currentTitle = $derived(workspaceTitle(page.url.pathname));

  $effect(() => {
    void prefs.activePack.images.workspaceBg;
    bgFallback = false;
  });
  onMount(() => prefs.hydrate(data?.themeStudio));
</script>

<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>

<div class="workspace-shell" data-backdrop={prefs.backdropStrength}>
  <div class="workspace-atmosphere" aria-hidden="true">
    {#if prefs.backdropStrength !== 'minimal'}
      <img
        class="atmosphere-artwork"
        src={bgSrc}
        alt=""
        decoding="async"
        use:onElementError={() => (bgFallback = true)}
      />
    {/if}
    <div class="atmosphere-veil"></div>
  </div>

  <a class="skip" href="#workspace-main">跳到工作台内容</a>

  <WorkspaceSidebar {siteName} {prefs} />

  <div class="workspace">
    <header class="command-bar">
      <div class="breadcrumb">
        <a class="crumb-root" href="/workspace">工作台</a>
        <span class="crumb-sep" aria-hidden="true">/</span>
        <strong class="crumb-current">{currentTitle}</strong>
      </div>

      <div class="command-actions">
        <WorkspaceThemeDialog {prefs} />
        <span class="private-badge"><i aria-hidden="true"></i>私人空间</span>
      </div>
    </header>

    <div class="workspace-content" id="workspace-main" tabindex="-1">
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

  @media (max-width: 960px) {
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
  }
</style>
