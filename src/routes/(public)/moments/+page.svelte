<script lang="ts">
  import Listing from '$lib/components/public/Listing.svelte';
  import { publicLabels } from '$lib/content/public';
  let { data } = $props();
</script>

<Listing
  title={publicLabels['moment']}
  items={data.items}
  page={data.page}
  total={data.total}
  path="/moments"
  tags={data.tags}
  selected={data.selected}
  variant="moments"
/>
