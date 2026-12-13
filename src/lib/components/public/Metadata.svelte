<script lang="ts">
  import { page } from '$app/state';
  import { buildPublicMetadata } from '$lib/content/metadata';
  let {
    title,
    description,
    path,
    type = 'website',
    image = null
  }: {
    title?: string;
    description?: string;
    path: string;
    type?: 'website' | 'article';
    image?: string | null;
  } = $props();
  const metadata = $derived(
    buildPublicMetadata({
      title,
      description,
      path,
      type,
      image,
      identity: page.data.identity,
      siteUrl: page.data.siteUrl
    })
  );
</script>

<svelte:head>
  <title>{metadata.title}</title>
  <meta name="description" content={metadata.description} />
  <link rel="canonical" href={metadata.canonical} />
  <meta property="og:title" content={metadata.title} />
  <meta property="og:description" content={metadata.description} />
  <meta property="og:type" content={metadata.type} />
  <meta property="og:url" content={metadata.canonical} />
  <meta property="og:site_name" content={metadata.siteName} />
  {#if metadata.image}<meta property="og:image" content={metadata.image} />{/if}
</svelte:head>
