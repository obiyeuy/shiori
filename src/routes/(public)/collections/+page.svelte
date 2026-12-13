<script lang="ts">
  import CollectionIndex from '$lib/components/public/CollectionIndex.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  let { data } = $props();
</script>

<Metadata title="合集" description="围绕主题，自由浏览文章与笔记。" path="/collections" />
<CollectionIndex kind="collections" items={data.items} />
