<script lang="ts">
 import CollectionIndex from '$lib/components/public/CollectionIndex.svelte';
 let {data}=$props();
</script>
<svelte:head><title>系列 · 个人综合站</title><link rel="canonical" href="/series"/></svelte:head>
<CollectionIndex kind="series" items={data.items}/>
