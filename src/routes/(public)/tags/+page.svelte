<script lang="ts">
  import CollectionIndex from '$lib/components/public/CollectionIndex.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  let { data } = $props();
</script>

<Metadata title="标签" description="按标签浏览公开的文章、笔记与其他记录。" path="/tags" />
<CollectionIndex kind="tags" items={data.items} />
