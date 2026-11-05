<script lang="ts">
  import Listing from '$lib/components/public/Listing.svelte';
  import { publicLabels } from '$lib/content/public';
  let { data } = $props();
</script>

<Listing
  title={publicLabels['note']}
  items={data.items}
  page={data.page}
  total={data.total}
  path="/notes"
  tags={data.tags}
  selected={data.selected}
  variant="notes"
/>
