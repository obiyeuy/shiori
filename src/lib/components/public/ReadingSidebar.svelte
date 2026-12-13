<script lang="ts">
  import { readingMinutes } from '$lib/content/public';
  import { dateLabel } from './listing-utils';
  import type { PublicRow } from '$lib/content/public';
  import { publicLabels } from '$lib/content/public';
  import type { PublicDetailNavigation } from '$lib/content/public';
  import ReadingContext from './ReadingContext.svelte';
  import ContextSidebar from './ContextSidebar.svelte';
  import { decorateHeadings } from './reading-context';
  let { item, navigation }: { item: PublicRow; navigation: PublicDetailNavigation } = $props();
  const html = $derived(decorateHeadings(item.rendered_html));
  const minutes = $derived(readingMinutes(item.body_text ?? ''));
</script>

<aside class="reading-sidebar" aria-label="阅读导航">
  <section class="reading-info">
    <p class="kicker">READING SPACE</p>
    <strong>{publicLabels[item.type]}</strong>
    <p class="reading-meta">{dateLabel(item.first_published_at)} · {minutes} 分钟</p>
    {#if item.tag_names?.length}<div class="reading-tags">
        {#each item.tag_names as tag}<span>#{tag}</span>{/each}
      </div>{/if}
  </section>
  <ReadingContext mode="outline" outlineOpen {html} currentId={item.content_id} {navigation} />
  <ContextSidebar kind="detail" series={navigation.series} related={navigation.related} />
</aside>

<style>
  .reading-sidebar {
    min-width: 0;
    font-family: var(--font-display);
  }
  .reading-info {
    padding: 16px 17px;
    margin-bottom: 14px;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    background: var(--content-card);
    box-shadow: 0 10px 28px rgba(47, 39, 31, 0.07);
  }
  .kicker {
    margin: 0 0 8px;
    color: var(--primary);
    font: 0.6875rem/1.4 var(--font-display);
    letter-spacing: 0.14em;
  }
  strong {
    font: 600 1rem/1.4 var(--font-display);
  }
  .reading-meta {
    margin: 10px 0 0;
    color: var(--muted);
    font: 0.75rem/1.5 var(--font-display);
  }
  .reading-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 10px;
  }
  .reading-tags span {
    padding: 2px 7px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
  }
  .reading-sidebar :global(.reading-context) {
    margin: 0 0 14px;
  }
  .reading-sidebar :global(.outline) {
    padding: 10px 17px;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    box-shadow: 0 10px 28px rgba(47, 39, 31, 0.07);
  }
  .reading-sidebar :global(.outline nav) {
    max-height: 32vh;
    overflow-y: auto;
  }
  .reading-sidebar :global(.context-sidebar) {
    position: static;
    min-height: 0;
  }
</style>
