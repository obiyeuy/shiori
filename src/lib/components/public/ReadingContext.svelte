<script lang="ts">
  import { extractHeadings, uniqueNavigation, type NavigationItem } from './reading-context';
  import { subscribeReadingProgress } from './reading-progress';
  import { publicHref, type PublicType } from '$lib/content/public';
  let {
    html,
    currentId,
    navigation,
    mode = 'all',
    showNearby = true,
    outlineOpen = false
  }: {
    outlineOpen?: boolean;
    showNearby?: boolean;
    mode?: 'all' | 'outline' | 'related';
    html: string;
    currentId: string;
    navigation: {
      memberships?: { id: string; name: string; kind: 'series' | 'collection' }[];
      series: null | {
        id: string;
        name: string;
        total: number;
        previous: NavigationItem | null;
        next: NavigationItem | null;
      };
      previous: NavigationItem | null;
      next: NavigationItem | null;
      related: NavigationItem[];
    };
  } = $props();
  const headings = $derived(extractHeadings(html));
  const nearby = $derived(
    uniqueNavigation(
      currentId,
      [
        ...(navigation.series ? [navigation.series.previous, navigation.series.next] : []),
        navigation.previous,
        navigation.next
      ].filter(Boolean) as NavigationItem[]
    )
  );
  const related = $derived(
    uniqueNavigation(currentId, navigation.related).filter(
      (item) => !nearby.some((other) => other.content_id === item.content_id)
    )
  );
  let progress = $state<number | null>(null);
  let activeId = $state<string | null>(null);
  let host = $state<HTMLElement>();
  $effect(() => {
    void html;
    if (mode !== 'outline' || !host) {
      progress = null;
      return;
    }
    return subscribeReadingProgress(
      host,
      (value) => {
        progress = value;
      },
      (id) => {
        activeId = id;
      }
    );
  });
  const href = (item: NavigationItem) =>
    publicHref(item.type as PublicType, item.slug) +
    (navigation.series &&
    [navigation.series.previous?.content_id, navigation.series.next?.content_id].includes(item.content_id)
      ? `?series=${encodeURIComponent(navigation.series.id)}`
      : '');
</script>

{#if (mode !== 'related' && headings.length) || (mode !== 'outline' && (navigation.series || navigation.memberships?.length || (showNearby && nearby.length) || related.length))}
  <aside bind:this={host} class="reading-context" aria-label="阅读上下文">
    {#if mode !== 'related' && headings.length}<details class="outline" open={outlineOpen}>
        <summary
          ><div class="context-head">
            <p class="kicker">文章目录</p>
            {#if progress !== null}<span>{progress}%</span>{/if}
          </div></summary
        >
        <nav aria-label="文章目录">
          {#each headings as heading}<a
              class:sub={heading.level === 3}
              class:active={activeId === heading.id}
              aria-current={activeId === heading.id ? 'location' : undefined}
              href={`#${encodeURIComponent(heading.id)}`}>{heading.text}</a
            >{/each}
        </nav>
      </details>{/if}
    {#if mode !== 'outline' && navigation.memberships?.length}<section>
        <p class="kicker">收录于</p>
        {#each navigation.memberships as group}<a
            href={`/${group.kind === 'series' ? 'series' : 'collections'}/${encodeURIComponent(group.id)}`}
            >{group.name} · {group.kind === 'series' ? '系列' : '合集'}</a
          >{/each}
      </section>{/if}
    {#if mode !== 'outline' && navigation.series}<section>
        <p class="kicker">当前阅读系列</p>
        <a href={`/series/${encodeURIComponent(navigation.series.id)}`}>{navigation.series.name}</a><small
          >{navigation.series.total} 篇公开内容</small
        >
      </section>{/if}
    {#if mode !== 'outline' && showNearby && nearby.length}<section>
        <p class="kicker">继续阅读</p>
        {#each nearby as item}<a href={href(item)}>{item.title || item.summary}</a>{/each}
      </section>{/if}
    {#if mode !== 'outline' && related.length}<section>
        <p class="kicker">相关推荐</p>
        {#each related.slice(0, 3) as item}<a href={href(item)}>{item.title || item.summary}</a>{/each}
      </section>{/if}
  </aside>
{/if}

<style>
  .reading-context {
    display: grid;
    gap: 14px;
    margin: 14px 0 0;
    font-family: var(--font-display);
  }
  .reading-context > section,
  .outline {
    min-width: 0;
    padding: 18px 20px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .context-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .kicker {
    margin: 0 0 8px;
    padding-left: 10px;
    border-left: 3px solid var(--primary);
    color: var(--text);
    font: 700 0.875rem/1.4 var(--font-display);
  }
  .context-head .kicker {
    margin: 0;
  }
  .context-head span {
    font-size: 0.7rem;
    color: var(--muted);
  }
  summary {
    cursor: pointer;
    min-height: 44px;
    display: flex;
    align-items: center;
  }
  .context-head {
    width: 100%;
  }
  summary::marker {
    color: var(--primary);
  }
  nav {
    display: grid;
    gap: 2px;
    padding-top: 8px;
  }
  a {
    display: block;
    min-height: 44px;
    padding: 10px 0;
    color: var(--text);
    text-decoration: none;
    font: 0.8rem/1.55 var(--font-display);
    overflow-wrap: anywhere;
  }
  a:hover {
    color: var(--primary);
  }
  .outline nav a.active {
    color: var(--focus);
    background: color-mix(in srgb, var(--primary) 10%, var(--content-card));
    border-radius: 6px;
    box-shadow: inset 2px 0 var(--primary);
    padding-left: 10px;
  }
  a.sub {
    padding-left: 12px;
    color: var(--muted);
  }
  small {
    display: block;
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
    margin-top: 4px;
  }
  .outline nav {
    gap: 0;
  }
  .outline nav a {
    min-height: 38px;
    padding: 8px 0;
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.5;
  }
  .outline nav a.sub {
    min-height: 28px;
    padding: 4px 0 4px 14px;
    font-size: 0.725rem;
    font-weight: 400;
    line-height: 1.4;
  }
  .outline nav a.sub + a:not(.sub) {
    margin-top: 6px;
  }
  @media (max-width: 760px) {
    .reading-context {
      gap: 10px;
    }
    .reading-context > section,
    .outline {
      padding: 15px 16px;
    }
    .outline nav a,
    .outline nav a.sub {
      min-height: 44px;
    }
  }
</style>
