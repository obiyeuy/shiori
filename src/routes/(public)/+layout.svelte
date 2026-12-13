<script lang="ts">
  import { page } from '$app/state';
  import PublicLayout from '$lib/components/public/PublicLayout.svelte';
  import { publicShellProps } from '$lib/components/public/public-shell-props';

  let { children } = $props();
  // Every game below /games runs full-screen without the public site chrome.
  const standaloneGame = $derived(page.route.id?.startsWith('/(public)/games/') ?? false);
</script>

{#if standaloneGame}
  {@render children()}
{:else}
  <PublicLayout {...publicShellProps(page.data, 'listing')}>
    {@render children()}
  </PublicLayout>
{/if}
