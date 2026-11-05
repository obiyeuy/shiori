<script lang="ts">
  import GroupDirectory from '$lib/components/workspace/GroupDirectory.svelte';
  let { data, form } = $props();
</script>

<GroupDirectory {data} {form} />
