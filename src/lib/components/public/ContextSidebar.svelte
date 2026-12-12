<script lang="ts">
  import type { PublicRow } from '$lib/content/public';
  import { buildContext, type ContextKind, type ContextInput } from './context';
  import ScheduleWidget from './ScheduleWidget.svelte';
  let {
    kind = 'listing',
    label = '',
    total = null,
    selectedCount = 0,
    filters = null,
    related = [],
    series = null,
    summary = '',
    updates = [],
    stats = []
  }: {
    kind?: ContextKind;
    label?: string;
    total?: number | null;
    selectedCount?: number;
    filters?: { q: string; types: string[]; tags: string[] } | null;
    related?: Pick<PublicRow, 'content_id' | 'slug' | 'type' | 'title' | 'summary'>[];
    series?: {
      id: string;
      name: string;
      total: number;
      previous: Pick<PublicRow, 'content_id' | 'slug' | 'type' | 'title' | 'summary'> | null;
      next: Pick<PublicRow, 'content_id' | 'slug' | 'type' | 'title' | 'summary'> | null;
    } | null;
    summary?: string;
    updates?: Pick<PublicRow, 'content_id' | 'slug' | 'type' | 'title' | 'summary'>[];
    stats?: { label: string; value: number }[];
  } = $props();
  const context = $derived(buildContext(kind, { related, series, summary, updates } as ContextInput));
</script>

<aside class="context-sidebar" aria-label="当前页面上下文">
  {#if context.schedule}<section class="stats-panel">
      <p class="kicker">AT A GLANCE</p>
      {#each stats as stat}<div class="stat-row"><span>{stat.label}</span><strong>{stat.value}</strong></div>{/each}
    </section>
    <div class="schedule-card"><ScheduleWidget /></div>
    <section class="side-links">
      <p class="kicker">EXPLORE</p>
      <a href="/articles"><span>文章</span><small>慢慢读</small></a><a href="/notes"
        ><span>笔记</span><small>留下思路</small></a
      ><a href="/projects"><span>作品</span><small>做点东西</small></a>
    </section>{:else if kind === 'listing' && label}<section>
      <p class="kicker">CURRENT SECTION</p>
      <strong>{label}</strong><small>{total === null ? '公开内容索引' : `${total} 条公开记录`}</small
      >{#if selectedCount}<small>已应用 {selectedCount} 个标签条件</small>{/if}<a href="/tags">按主题浏览</a><a
        href="/series">按系列阅读</a
      >
    </section>{/if}
  {#if kind === 'search' && filters}<section>
      <p class="kicker">SEARCH FILTERS</p>
      {#if filters.q}<strong>“{filters.q}”</strong>{:else}<p class="muted">
          输入关键词开始搜索
        </p>{/if}{#if filters.types.length}<small>类型 · {filters.types.join('、')}</small
        >{/if}{#if filters.tags.length}<small>标签 · {filters.tags.length} 项</small>{/if}
    </section>{/if}
  {#each context.groups as group}
    {#if group === 'series' && context.series}<section>
        <p class="kicker">SERIES</p>
        <a href={`/series/${encodeURIComponent(context.series.id)}`}>{context.series.name}</a><small
          >{context.series.total} 篇公开内容</small
        >
      </section>
    {:else if group === 'related'}<section>
        <p class="kicker">RELATED</p>
        {#each context.related.slice(0, 3) as item}<a
            href={`/${item.type === 'article' ? 'articles' : item.type + 's'}/${item.slug}`}
            >{item.title || item.summary}</a
          >{/each}
      </section>
    {:else if group === 'summary' && context.summary}<section>
        <p class="kicker">ABOUT THIS PAGE</p>
        <p class="muted">{context.summary}</p>
      </section>
    {:else if group === 'updates'}<section>
        <p class="kicker">RECENT</p>
        {#each context.updates.slice(0, 3) as item}<a
            href={`/${item.type === 'article' ? 'articles' : item.type + 's'}/${item.slug}`}
            >{item.title || item.summary}</a
          >{/each}
      </section>{/if}
  {/each}
</aside>

<style>
  .context-sidebar {
    position: sticky;
    top: 86px;
    min-height: 120px;
    font-family: var(--font-display);
  }
  .context-sidebar > section,
  .context-sidebar > .schedule-card {
    padding: 16px 17px;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    background: var(--content-card);
    box-shadow: 0 10px 28px rgba(47, 39, 31, 0.07);
    margin: 0 0 14px;
  }
  .context-sidebar > section:last-child,
  .context-sidebar > .schedule-card:last-child {
    margin-bottom: 0;
  }
  .context-sidebar section {
    min-width: 0;
  }
  .context-sidebar > .schedule-card {
    padding-top: 16px;
    padding-bottom: 14px;
  }
  .context-sidebar section + section {
    border-top: 0;
  }
  :global(.schedule-card .schedule-widget) {
    margin: 0;
    border-bottom: 0;
    padding: 0;
  }
  .kicker {
    margin: 0 0 8px;
    color: var(--primary);
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 0.6875rem;
    line-height: 1.4;
    letter-spacing: 0.14em;
  }
  .context-sidebar strong {
    display: block;
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 1rem;
    line-height: 1.4;
  }
  .context-sidebar a {
    display: block;
    color: var(--text);
    text-decoration: none;
    font-family: var(--font-display);
    font-size: 0.875rem;
    line-height: 1.6;
    margin: 6px 0;
  }
  .context-sidebar a:hover {
    color: var(--primary);
  }
  .context-sidebar small {
    display: block;
    color: var(--muted);
    font-family: var(--font-display);
    font-size: 0.75rem;
    margin-top: 4px;
  }
  .context-sidebar > .stats-panel,
  .context-sidebar > .side-links {
    box-shadow: 0 4px 14px rgba(47, 39, 31, 0.04);
  }
  .stats-panel .kicker,
  .side-links .kicker {
    color: var(--muted);
    font-weight: 500;
    letter-spacing: 0.12em;
  }
  .stats-panel {
    display: grid;
    gap: 8px;
  }
  .stats-panel .kicker {
    margin-bottom: 2px;
  }
  .stat-row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 10px;
    min-height: 28px;
    padding-bottom: 6px;
    border-bottom: 1px dotted color-mix(in srgb, var(--line) 65%, transparent);
    font-size: 0.8125rem;
    color: var(--muted);
  }
  .stat-row:last-child {
    border-bottom: 0;
  }
  .stat-row strong {
    font-family: var(--font-accent);
    font-size: 0.8125rem;
    color: var(--text);
  }
  .side-links a {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    padding: 7px 0;
    margin: 0;
    border-bottom: 1px dashed color-mix(in srgb, var(--line) 65%, transparent);
  }
  .side-links a:last-child {
    border-bottom: 0;
  }
  .side-links a small {
    margin: 0;
    font-size: 0.6875rem;
  }
  .muted {
    color: var(--muted);
    font-family: var(--font-display);
    font-size: 0.8125rem;
    margin: 0;
  }
  @media (max-width: 950px) {
    .context-sidebar {
      display: none;
    }
  }
</style>
