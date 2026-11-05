<script lang="ts">
  import NavIcon from './NavIcon.svelte';
  import { dateLabel, itemHref, itemLabel, tagsFor, typePath, type ListingItem } from './listing-utils';
  let { items }: { items: ListingItem[] } = $props();
</script>

<ol class="moment-timeline" aria-label="动态时间线">
  {#each items as item (item.version_id)}
    <li class="moment-entry">
      <time datetime={new Date(item.update_at ?? item.first_published_at ?? item.published_at).toISOString()}
        >{dateLabel(item.update_at ?? item.first_published_at ?? item.published_at)}</time
      >
      <span class="moment-marker" aria-hidden="true"></span>
      <a href={itemHref(item)}>
        <span class="moment-kicker"><NavIcon name={typePath(item)} size={13} />动态记录</span>
        <h3>{itemLabel(item)}</h3>
        {#if item.summary}<p>{item.summary}</p>{/if}
        {#if tagsFor(item).length}<span class="moment-tags"
            >{#each tagsFor(item) as tag}<span>#{tag}</span>{/each}</span
          >{/if}
      </a>
    </li>
  {/each}
</ol>

<style>
  .moment-timeline {
    position: relative;
    display: grid;
    gap: 0;
    list-style: none;
    margin: 0;
    padding: 8px 0;
  }
  .moment-timeline::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 92px;
    width: 1px;
    background: var(--line);
  }
  .moment-entry {
    position: relative;
    display: grid;
    grid-template-columns: 76px 32px minmax(0, 1fr);
    gap: 0;
    min-width: 0;
    padding: 20px 0;
  }
  .moment-entry time {
    padding-top: 3px;
    color: var(--muted);
    font: 0.68rem/1.4 var(--font-mono);
    text-align: right;
  }
  .moment-marker {
    z-index: 1;
    justify-self: center;
    width: 10px;
    height: 10px;
    margin-top: 6px;
    border: 2px solid var(--primary);
    border-radius: 50%;
    background: var(--content-card);
  }
  .moment-entry > a {
    display: grid;
    gap: 8px;
    min-width: 0;
    padding-left: 16px;
    color: var(--text);
    text-decoration: none;
  }
  .moment-entry > a:hover h3 {
    color: var(--primary);
  }
  .moment-kicker {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font: 0.68rem/1.4 var(--font-mono);
  }
  .moment-kicker :global(svg) {
    color: var(--primary);
  }
  h3 {
    margin: 0;
    font: 600 1.08rem/1.4 var(--font-display);
    overflow-wrap: anywhere;
  }
  .moment-entry p {
    margin: 0;
    color: var(--muted);
    font: 0.8rem/1.7 var(--font-display);
  }
  .moment-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .moment-tags > span {
    padding: 2px 6px;
    background: var(--soft);
    color: var(--muted);
    font: 0.65rem/1.4 var(--font-body);
  }
  @media (max-width: 620px) {
    .moment-timeline::before {
      left: 66px;
    }
    .moment-entry {
      grid-template-columns: 54px 24px minmax(0, 1fr);
    }
    .moment-entry time {
      font-size: 0.61rem;
    }
    .moment-entry > a {
      padding-left: 10px;
    }
  }
</style>
