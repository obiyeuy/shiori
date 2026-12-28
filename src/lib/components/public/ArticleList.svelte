<script lang="ts">
  import { sizedImage, imageSrcset, coverLoading } from '$lib/presentation/images';
  import NavIcon from './NavIcon.svelte';
  import { onElementError } from '$lib/actions/media-events';
  import { demoContentCovers } from './demo-content-covers';
  import {
    coverFor,
    dateLabel,
    isUpdated,
    itemHref,
    itemLabel,
    readingTime,
    tagsFor,
    typePath,
    type ListingItem
  } from './listing-utils';
  let {
    items,
    eagerCount = 2,
    demoCovers = demoContentCovers
  }: {
    items: ListingItem[];
    eagerCount?: number;
    demoCovers?: Record<string, import('./demo-content-covers').CardCover>;
  } = $props();
  let failed = $state<Record<string, boolean>>({});
</script>

<ul class="article-list" aria-label="文章列表">
  {#each items as item, index (item.version_id)}
    {@const cover = coverFor(item, demoCovers)}
    <li class="article-entry">
      <a class="article-link" href={itemHref(item)}>
        {#if cover && !failed[cover.src]}<img
            class="article-cover"
            src={sizedImage(cover.src, 480)}
            srcset={imageSrcset(cover.src, [360, 480, 800])}
            sizes="(max-width:620px) calc(100vw - 64px), 150px"
            width="150"
            height="102"
            decoding="async"
            alt=""
            loading={coverLoading(index, eagerCount)}
            use:onElementError={() => (failed[cover.src] = true)}
          />{/if}
        <span class="article-copy">
          <span class="article-kicker"
            ><NavIcon name={typePath(item)} size={13} />{isUpdated(item) ? '更新于 ' : ''}{dateLabel(
              item.update_at ?? item.first_published_at ?? item.published_at
            )} · {readingTime(item)} 分钟</span
          >
          <h3>{itemLabel(item)}</h3>
          {#if item.summary}<span class="article-summary">{item.summary}</span>{/if}
          {#if tagsFor(item).length}<span class="article-tags"
              >{#each tagsFor(item) as tag}<span>#{tag}</span>{/each}</span
            >{/if}
        </span>
      </a>
    </li>
  {/each}
</ul>

<style>
  .article-list {
    display: grid;
    gap: 0;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .article-entry {
    border-top: 1px solid var(--line);
  }
  .article-entry:last-child {
    border-bottom: 1px solid var(--line);
  }
  .article-link {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'copy';
    align-items: center;
    gap: 24px;
    min-width: 0;
    padding: 24px 0;
    color: var(--text);
    text-decoration: none;
  }
  .article-link:has(.article-cover) {
    grid-template-columns: minmax(0, 1fr) 150px;
    grid-template-areas: 'copy cover';
  }
  .article-link:hover h3 {
    color: var(--primary);
  }
  .article-copy {
    grid-area: copy;
    display: grid;
    gap: 9px;
    min-width: 0;
  }
  .article-kicker {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--muted);
    font: 0.7rem/1.4 var(--font-mono);
    letter-spacing: 0.02em;
  }
  .article-kicker :global(svg) {
    color: var(--primary);
  }
  h3 {
    margin: 0;
    font: 600 clamp(1.15rem, 2vw, 1.5rem)/1.35 var(--font-display);
    overflow-wrap: anywhere;
  }
  .article-summary {
    color: var(--muted);
    font: 0.82rem/1.7 var(--font-display);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  .article-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .article-tags > span {
    padding: 2px 7px;
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
    color: var(--muted);
    font: 0.68rem/1.4 var(--font-body);
  }
  .article-cover {
    grid-area: cover;
    width: 150px;
    height: 102px;
    object-fit: cover;
    border-radius: 10px;
    background: var(--soft);
  }
  @media (max-width: 620px) {
    .article-link {
      gap: 12px;
      padding: 19px 0;
    }
    .article-link:has(.article-cover) {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'cover' 'copy';
    }
    .article-cover {
      width: 100%;
      height: 150px;
    }
    .article-copy {
      gap: 7px;
    }
  }
</style>
