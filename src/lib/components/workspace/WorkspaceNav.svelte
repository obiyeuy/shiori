<script lang="ts">
  import { page } from '$app/state';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import { isWorkspaceLinkActive, workspaceNavGroups } from './workspace-nav';

  let { onnavigate }: { onnavigate?: () => void } = $props();
  const isActive = (href: string) => isWorkspaceLinkActive(page.url.pathname, href);
</script>

<nav class="sidebar-nav" aria-label="工作台导航">
  {#each workspaceNavGroups as group (group.label)}
    <div class="nav-group">
      <p class="nav-label">{group.label}</p>
      {#each group.items as [href, label, icon] (href)}
        <a
          class="nav-link"
          class:active={isActive(href)}
          {href}
          aria-current={isActive(href) ? 'page' : undefined}
          onclick={() => onnavigate?.()}
        >
          <span class="nav-icon"><NavIcon name={icon} /></span>
          <span class="nav-text">{label}</span>
        </a>
      {/each}
    </div>
  {/each}
</nav>

<style>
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
</style>
