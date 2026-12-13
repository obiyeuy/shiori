<script lang="ts">
  import Listing from '$lib/components/public/Listing.svelte';
  let { data } = $props();
</script>

<Listing title="全部更新" items={data.items} page={data.page} total={data.total} path="/updates" />
