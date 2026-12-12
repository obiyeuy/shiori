<script lang="ts">
  import { page } from '$app/state';
  import PublicLayout from '$lib/components/public/PublicLayout.svelte';
  import { publicShellProps } from '$lib/components/public/public-shell-props';

  let { children } = $props();
</script>

<PublicLayout {...publicShellProps(page.data, 'search')}>
  {@render children()}
</PublicLayout>
