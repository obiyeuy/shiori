<script lang="ts">
  import NavIcon from './NavIcon.svelte';
  import { dateLabel, itemHref, itemLabel, readingTime, tagsFor, typePath, type ListingItem } from './listing-utils';
  let { items }: { items: ListingItem[] } = $props();
</script>

<div class="note-grid" aria-label="笔记列表">
  {#each items as item (item.version_id)}
    <a class="note-entry" href={itemHref(item)}>
      <span class="note-meta"
        ><NavIcon name={typePath(item)} size={13} />{dateLabel(
          item.update_at ?? item.first_published_at ?? item.published_at
        )} · {readingTime(item)} 分钟</span
      >
      <h3>{itemLabel(item)}</h3>
      {#if item.summary}<p>{item.summary}</p>{/if}
      {#if tagsFor(item).length}<span class="note-tags"
          >{#each tagsFor(item) as tag}<span>#{tag}</span>{/each}</span
        >{/if}
    </a>
  {/each}
</div>

<style>
  .note-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1px;
    background: var(--line);
    border: 1px solid var(--line);
  }
  .note-entry {
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
    min-height: 190px;
    padding: 20px;
    background: var(--content-card);
    color: var(--text);
    text-decoration: none;
  }
  .note-entry:hover h3 {
    color: var(--primary);
  }
  .note-meta {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font: 0.68rem/1.4 var(--font-mono);
  }
  .note-meta :global(svg) {
    color: var(--primary);
  }
  h3 {
    margin: 0;
    font: 600 1.05rem/1.4 var(--font-display);
    overflow-wrap: anywhere;
  }
  .note-entry p {
    margin: 0;
    color: var(--muted);
    font: 0.78rem/1.7 var(--font-display);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
    overflow: hidden;
  }
  .note-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: auto;
  }
  .note-tags > span {
    padding: 2px 6px;
    color: var(--muted);
    font: 0.65rem/1.4 var(--font-body);
    background: var(--soft);
  }
  @media (max-width: 620px) {
    .note-grid {
      grid-template-columns: 1fr;
    }
    .note-entry {
      min-height: 0;
      padding: 18px;
    }
  }
</style>
