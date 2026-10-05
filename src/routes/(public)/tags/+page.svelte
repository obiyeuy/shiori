<script lang="ts">
 import CollectionIndex from '$lib/components/public/CollectionIndex.svelte';
 let {data}=$props();
</script>
<svelte:head><title>标签 · 个人综合站</title><link rel="canonical" href="/tags"/></svelte:head>
<CollectionIndex kind="tags" items={data.items}/>
