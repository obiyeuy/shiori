<script lang="ts">
  import CollectionIndex from '$lib/components/public/CollectionIndex.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  let { data } = $props();
</script>

<Metadata title="系列" description="沿着系列的阅读顺序，浏览相关的公开文章与笔记。" path="/series" />
<CollectionIndex kind="series" items={data.items} />
