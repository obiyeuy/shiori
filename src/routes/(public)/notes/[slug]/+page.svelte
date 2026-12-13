<script lang="ts">
  import Detail from '$lib/components/public/Detail.svelte';
  let { data } = $props();
</script>

<Detail item={data.item} giscus={data.giscus} navigation={data.navigation} />
