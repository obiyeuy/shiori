<script lang="ts">
  import { sizedImage, imageSrcset, coverLoading } from '$lib/presentation/images';
  import {
    dateLabel as date,
    coverFor as resolveCover,
    isUpdated as updated,
    statusLabel,
    tagsFor as tags,
    readingTime
  } from './listing-utils';
  import { publicHref, publicLabels, publicPaths, type PublicCard, type PublicRow } from '$lib/content/public';
  import NavIcon from './NavIcon.svelte';
  import { onElementError } from '$lib/actions/media-events';
  import ContentIllustration from './ContentIllustration.svelte';
  import type { CardCover } from './demo-content-covers';
  let {
    items,
    eagerCount = 2,
    variant = 'list',
    fullWidth = false,
    demoCovers = {}
  }: {
    items: (PublicRow | PublicCard)[];
    eagerCount?: number;
    variant?: 'list' | 'article' | 'featured' | 'projects' | 'moments' | 'notes' | 'home';
    fullWidth?: boolean;
    demoCovers?: Record<string, CardCover>;
  } = $props();
  let failedCovers = $state<Record<string, boolean>>({});
  const coverFor = (item: PublicRow | PublicCard) => resolveCover(item, demoCovers);
</script>

{#if !items.length}
  <div class="empty" role="status" aria-live="polite">
    <NavIcon name="articles" size={24} />
    <p>这个栏目暂时还没有公开内容。</p>
  </div>
{:else}
  <ul class={`${variant} content-list`} class:home-rail={fullWidth}>
    {#each items as item, index (item.version_id)}
      {@const cover = coverFor(item)}
      <li class:inset-cover={fullWidth && !!cover && !failedCovers[cover.src]}>
        <div class="item-copy">
          <div class="title-row">
            <a class="item-title" href={publicHref(item.type, item.slug)}
              ><h3>{item.title || item.summary || publicLabels[item.type]}</h3></a
            >
            {#if variant === 'featured'}<span class="pin-mark" title="精选内容" aria-label="精选"
                ><NavIcon name="pin" size={14} /><span>精选</span></span
              >{/if}
          </div>
          <p class="meta">
            <span class="meta-type"><NavIcon name={publicPaths[item.type]} size={13} />{publicLabels[item.type]}</span>
            <span class="meta-item"
              ><NavIcon name="calendar" size={13} /><span
                >{updated(item) ? '更新于 ' : ''}{date(
                  item.update_at ?? item.first_published_at ?? item.published_at
                )}</span
              ></span
            >
            {#if item.type === 'project' && statusLabel(item.payload.projectStatus)}
              <span class="meta-item project-status"
                ><span class="status-dot"></span>{statusLabel(item.payload.projectStatus)}</span
              >
            {:else}<span class="meta-item"><NavIcon name="clock" size={13} />{readingTime(item)} 分钟</span>{/if}
          </p>
          {#if item.summary}<p class="summary">{item.summary}</p>{/if}
          {#if tags(item).length}<div class="tag-row" aria-label="标签">
              {#each tags(item) as tag}<span>#{tag}</span>{/each}
            </div>{/if}
        </div>
        {#if cover && !failedCovers[cover.src]}
          <a class="card-visual real-cover" href={publicHref(item.type, item.slug)} tabindex="-1" aria-hidden="true"
            ><picture>
              <source
                media="(max-width:760px)"
                srcset="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
              />
              <img
                src={sizedImage(cover.src, 480)}
                srcset={imageSrcset(cover.src, [360, 480, 800])}
                sizes="(max-width:760px) 160px, 224px"
                decoding="async"
                style:object-position={cover.position ?? 'center'}
                alt=""
                width="224"
                height="176"
                loading={coverLoading(index, eagerCount)}
                use:onElementError={() => (failedCovers[cover.src] = true)}
              /></picture
            ></a
          >
        {:else if fullWidth}
          <div class="card-visual type-visual" aria-hidden="true"><ContentIllustration type={item.type} /></div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .content-list {
    --card-muted: color-mix(in srgb, var(--text) 65%, var(--content-card));
    list-style: none;
    padding: 0;
    width: 100%;
    max-width: 720px;
    margin: 0 auto;
    min-width: 0;
  }
  .content-list li {
    display: flex;
    align-items: center;
    gap: 20px;
    min-width: 0;
    padding: 24px 0;
    border-bottom: 1px solid var(--line);
  }
  .item-copy {
    min-width: 0;
    flex: 1;
  }
  .title-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .item-title {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    min-width: 0;
    text-decoration: none;
    color: var(--text);
  }
  .item-title::before {
    content: '';
    flex: none;
    width: 3px;
    height: 18px;
    margin-top: 6px;
    border-radius: 99px;
    background: var(--primary);
  }
  .item-title h3 {
    margin: 0;
    font: 700 1.35rem/1.28 var(--font-display);
    letter-spacing: 0.005em;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .item-title:hover {
    color: var(--primary);
  }
  .pin-mark {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
    color: var(--primary);
    font: 500 0.6875rem/1.4 var(--font-body);
  }
  .meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin: 12px 0 0;
    color: var(--card-muted);
    font: 600 0.875rem/1.55 var(--font-body);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.01em;
  }
  .meta-item,
  .meta-type {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .meta :global(svg) {
    width: 14px;
    height: 14px;
    box-sizing: content-box;
    padding: 4px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    color: var(--card-muted);
  }
  .meta-type :global(svg) {
    color: var(--primary);
  }
  .status-dot {
    width: 5px;
    height: 5px;
    background: var(--primary);
    border-radius: 50%;
  }
  .summary {
    margin: 12px 0 0;
    color: color-mix(in srgb, var(--card-muted) 88%, var(--content-card));
    font: 0.8125rem/1.7 var(--font-display);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  .tag-row {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 14px;
  }
  .tag-row span {
    padding: 3px 9px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
    color: var(--card-muted);
    font: 0.75rem/1.45 var(--font-body);
  }
  .card-visual {
    position: relative;
    flex: 0 0 96px;
    width: 96px;
    height: 96px;
  }
  .real-cover {
    flex-basis: 112px;
    width: 112px;
    height: 88px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--content-card);
  }
  .real-cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.25s ease;
  }
  .type-visual {
    color: var(--primary);
  }
  .empty {
    display: grid;
    place-items: center;
    gap: 8px;
    padding: 32px 16px;
    color: var(--muted);
  }
  .empty p {
    margin: 0;
  }
  .home-rail.content-list {
    max-width: none;
    display: grid;
    gap: 14px;
  }
  .home-rail.content-list li {
    min-height: 0;
    padding: 15px 16px;
    border: 0;
    border-radius: 16px;
    background: var(--content-card);
    box-shadow: none;
  }
  .home-rail.content-list li:hover {
    background: var(--content-card);
  }
  .home-rail .item-copy {
    display: flex;
    flex-direction: column;
    align-self: stretch;
  }
  .home-rail .meta {
    gap: 7px 12px;
    margin-top: 10px;
    font-size: 0.78rem;
    line-height: 1.5;
  }
  .home-rail .meta :global(svg) {
    width: 12px;
    height: 12px;
    padding: 3px;
  }
  .home-rail .item-title h3 {
    font-size: 1.14rem;
    line-height: 1.38;
  }
  .home-rail.content-list .summary {
    max-inline-size: 44em;
    margin-top: 9px;
    font-size: 0.8rem;
  }
  .home-rail .tag-row {
    margin-top: 10px;
    padding-top: 0;
  }
  .home-rail .tag-row span {
    padding: 2px 7px;
    font-size: 0.7rem;
  }
  .home-rail.content-list li.inset-cover {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(156px, 28%, 224px);
    align-items: stretch;
    gap: 22px;
    padding: 8px 8px 8px 20px;
    overflow: hidden;
  }
  .home-rail .inset-cover .item-copy {
    padding: 10px 0;
  }
  .home-rail .inset-cover .real-cover {
    align-self: stretch;
    width: auto;
    height: auto;
    min-height: 0;
    border-radius: 10px;
  }
  .home-rail .inset-cover .real-cover img {
    position: absolute;
    inset: 0;
  }
  .home-rail .real-cover:hover img {
    transform: scale(1.035);
  }
  .moments.content-list {
    border-top: 1px solid var(--line);
  }
  .moments.content-list li {
    padding: 26px 0 28px;
    padding-left: 18px;
  }
  .moments.content-list .summary {
    display: block;
    -webkit-line-clamp: initial;
    line-clamp: initial;
    overflow: visible;
  }
  @media (max-width: 760px) {
    .content-list li {
      gap: 12px;
      padding-block: 18px;
    }
    .home-rail.content-list {
      gap: 10px;
    }
    .home-rail.content-list li {
      min-height: 0;
      padding: 15px 16px;
      border-radius: 16px;
    }
    .home-rail.content-list li.inset-cover {
      display: flex;
      gap: 0;
      min-height: 0;
      padding: 15px 16px;
    }
    .home-rail .item-copy {
      display: block;
    }
    .home-rail .inset-cover .item-copy {
      padding: 0;
    }
    .item-title {
      gap: 9px;
    }
    .item-title h3 {
      font-size: 1.14rem;
      line-height: 1.38;
    }
    .item-title::before {
      height: 16px;
      margin-top: 5px;
    }
    .meta {
      gap: 7px 12px;
      margin-top: 10px;
      font-size: 0.78rem;
      line-height: 1.5;
    }
    .meta :global(svg) {
      width: 12px;
      height: 12px;
      padding: 3px;
    }
    .summary {
      margin-top: 9px;
      font-size: 0.8rem;
      line-height: 1.65;
    }
    .home-rail .meta {
      margin-top: 10px;
    }
    .home-rail .item-title h3 {
      font-size: 1.14rem;
      line-height: 1.38;
    }
    .home-rail.content-list .summary {
      margin-top: 9px;
      font-size: 0.8rem;
    }
    .tag-row {
      margin-top: 11px;
      gap: 5px;
    }
    .home-rail .tag-row {
      margin-top: 10px;
      padding-top: 0;
    }
    .tag-row span {
      padding: 2px 7px;
      font-size: 0.7rem;
    }
    .type-visual,
    .real-cover {
      display: none;
    }
    .pin-mark span {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .real-cover img {
      transition: none;
    }
    .home-rail .real-cover:hover img {
      transform: none;
    }
  }
</style>
