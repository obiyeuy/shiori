<script lang="ts">
  import { page } from '$app/state';
  import PublicLayout from '$lib/components/public/PublicLayout.svelte';
  let { children } = $props();
  const isPublic = $derived(page.route.id?.startsWith('/(public)') || page.route.id === '/search');
  const identity = $derived(page.data.identity);
  // Every game below /games runs full-screen without the public site chrome.
  const standaloneGame = $derived(page.route.id?.startsWith('/(public)/games/') ?? false);
</script>

{#if isPublic && !standaloneGame}
  <PublicLayout
    tools={page.data.hasTools}
    hasPublicServices={page.data.hasPublicServices}
    isOwner={Boolean(page.data.isOwner)}
    publicTheme={identity?.publicTheme}
    siteName={identity?.siteName}
    intro={identity?.intro}
    banner={identity?.banner}
    status={identity?.status}
    socialLinks={identity?.socialLinks}
    contextKind={page.route.id === '/search' ? 'search' : 'listing'}
  >
    {@render children()}
  </PublicLayout>
{:else}
  {@render children()}
{/if}
