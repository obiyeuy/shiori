<script lang="ts">
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import { publicHref } from '$lib/content/public';
  let { data } = $props();
  // `data.name` is the canonical series id; encode once in the query string without risking malformed URI decode.
  const id = $derived(data.name);
</script>

<Metadata title={data.name} description={data.description} path={data.path} />
<main class="series-reading">
  <a href="/series">← 全部系列</a><PageHeading
    title={data.name}
    intro={data.description || '沿着章节顺序，逐篇阅读。'}
    eyebrow="READ IN ORDER"
    icon="series"
  />
  <p class="muted">共 {data.total} 篇公开章节</p>
  <ol aria-label="按系列阅读顺序" start={(data.page - 1) * 20 + 1}>
    {#each data.items as item}<li>
        <a href={`${publicHref(item.type, item.slug)}?series=${encodeURIComponent(id)}`}
          ><strong>{item.title}</strong>{#if item.summary}<p>{item.summary}</p>{/if}</a
        >
      </li>{/each}
  </ol>
  <Pagination
    class="series-pagination"
    label="系列分页"
    previous={data.page > 1 ? `?page=${data.page - 1}` : null}
    next={data.page * 20 < data.total ? `?page=${data.page + 1}` : null}
  />
</main>

<style>
  .series-reading {
    max-width: 900px;
    margin: auto;
    font-family: var(--font-display);
  }
  .muted {
    color: var(--muted);
  }
  ol {
    padding-left: 32px;
  }
  li {
    padding: 18px 16px;
    border-bottom: 1px solid var(--line);
  }
  li::marker {
    color: var(--primary);
  }
  li a {
    display: block;
    color: var(--text);
    text-decoration: none;
  }
  li p {
    color: var(--muted);
    line-height: 1.7;
  }
  :global(.series-pagination) {
    display: flex;
    gap: 24px;
  }
  a {
    min-height: 44px;
  }
  li:hover {
    background: var(--content-card);
  }
</style>
