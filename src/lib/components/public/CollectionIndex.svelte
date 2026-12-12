<script lang="ts">
  import PageHeading from './PageHeading.svelte';
  import NavIcon from './NavIcon.svelte';
  let {
    kind,
    items
  }: {
    kind: 'tags' | 'series' | 'collections';
    items: { id: string; name: string; count: string | number; description?: string | null }[];
  } = $props();
  const series = $derived(kind !== 'tags');
  const label = $derived(kind === 'collections' ? '合集' : kind === 'series' ? '系列' : '标签');
</script>

<main class="collection-index">
  <PageHeading
    title={label}
    icon={kind === 'collections' ? 'series' : kind}
    eyebrow={series ? 'FOLLOW THE SERIES' : 'FIND YOUR THREAD'}
    intro={kind === 'collections'
      ? '围绕一个主题，自由浏览值得一起阅读的内容。'
      : series
        ? '从一个系列出发，沿着阅读留下的线索继续走。'
        : '从一个关键词出发，沿着兴趣留下的线索继续走。'}
  />
  <p class="index-count">{items.length} 个{label}</p>
  {#if !items.length}<p class="index-empty" role="status">暂无公开{label}。</p>
  {:else}<ul class:series-grid={series}>
      {#each items as item (item.id)}
        <li>
          <a href={`/${kind}/${encodeURIComponent(item.id)}`}>
            <span class="item-icon"><NavIcon name={kind === 'collections' ? 'series' : kind} size={18} /></span>
            <div class="item-copy">
              <strong>{item.name}</strong>{#if series && item.description}<p>{item.description}</p>{/if}<span
                class="count">{item.count} 篇公开记录</span
              >
            </div>
          </a>
        </li>
      {/each}
    </ul>{/if}
</main>

<style>
  .collection-index {
    max-width: 1080px;
    min-width: 0;
    margin: auto;
    font-family: var(--font-display);
  }
  .index-count {
    margin: 16px 0 12px;
    color: var(--muted);
    font-size: 0.78rem;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 12px;
  }
  .series-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
  }
  li {
    min-width: 0;
  }
  a {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    height: 100%;
    padding: 18px 16px;
    border-radius: 16px;
    background: var(--content-card);
    color: var(--text);
    text-decoration: none;
  }
  a:hover strong {
    color: var(--primary);
  }
  .item-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    color: var(--primary);
  }
  .item-copy {
    min-width: 0;
  }
  strong {
    display: block;
    font: 700 1.14rem/1.38 var(--font-display);
    overflow-wrap: anywhere;
  }
  .count {
    display: block;
    margin-top: 8px;
    color: var(--muted);
    font-size: 0.78rem;
  }
  p {
    margin: 9px 0 0;
    color: var(--muted);
    font: 0.8rem/1.65 var(--font-display);
  }
  .index-empty {
    padding: 24px 16px;
    border-radius: 16px;
    background: var(--content-card);
  }
  @media (max-width: 760px) {
    ul,
    .series-grid {
      grid-template-columns: 1fr;
      gap: 10px;
    }
    a {
      padding: 15px 16px;
    }
  }
</style>
