<script lang="ts">
  import { sizedImage, imageSrcset } from '$lib/presentation/images';
  import type { Snippet } from 'svelte';
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import { queryHref } from '$lib/presentation/query';
  import PageHeading from './PageHeading.svelte';
  import Metadata from './Metadata.svelte';
  import { demoContentCovers } from './demo-content-covers';
  import { isDirectCoverUrl } from './listing-utils';
  import ArticleList from './ArticleList.svelte';
  import NoteGrid from './NoteGrid.svelte';
  import MomentTimeline from './MomentTimeline.svelte';
  import DirectoryList from './DirectoryList.svelte';
  import type { PublicCard, PublicRow } from '$lib/content/public';
  let {
    title,
    items,
    page,
    total,
    path,
    tags = [],
    selected = [],
    variant = 'list',
    description = '',
    cover = null,
    introContent
  }: {
    title: string;
    items: (PublicRow | PublicCard)[];
    page: number;
    total: number;
    path: string;
    tags?: { id: string; name: string }[];
    selected?: string[];
    variant?: 'list' | 'article' | 'projects' | 'moments' | 'notes';
    description?: string;
    cover?: string | null;
    introContent?: Snippet;
  } = $props();
  const moods: Record<string, { eyebrow: string; intro: string; icon: string; tone: string }> = {
    '/articles': {
      eyebrow: 'ESSAYS & IDEAS',
      intro: '把一个问题想透，把值得分享的思考写下来。',
      icon: 'articles',
      tone: 'var(--primary)'
    },
    '/notes': {
      eyebrow: 'FIELD NOTES',
      intro: '边学边记。留下思路、方法和下一次能用上的线索。',
      icon: 'notes',
      tone: 'var(--primary)'
    },
    '/moments': {
      eyebrow: 'SMALL DAYS',
      intro: '一些近况，一点碎碎念。收藏日常里轻轻闪光的片刻。',
      icon: 'moments',
      tone: 'var(--primary)'
    },
    '/projects': {
      eyebrow: 'THE WORKSHOP',
      intro: '从念头到成品，在这里展示尝试、进展和作品。',
      icon: 'projects',
      tone: 'var(--primary)'
    },
    '/tools': {
      eyebrow: 'TOOLBOX',
      intro: '把重复的事情交给工具，给喜欢的事情留一点时间。',
      icon: 'tools',
      tone: 'var(--primary)'
    },
    '/resources': {
      eyebrow: 'BOOKMARK SHELF',
      intro: '认真用过、值得收藏的链接与资源。',
      icon: 'resources',
      tone: 'var(--primary)'
    },
    '/updates': {
      eyebrow: 'LATEST ENTRIES',
      intro: '文章、笔记与日常，沿着时间慢慢生长。',
      icon: 'articles',
      tone: 'var(--primary)'
    }
  };
  const collection = $derived(
    path.startsWith('/series/')
      ? 'series'
      : path.startsWith('/collections/')
        ? 'collection'
        : path.startsWith('/tags/')
          ? 'tag'
          : null
  );
  const mood = $derived(
    collection
      ? {
          eyebrow: collection === 'series' ? 'READ IN ORDER' : 'EXPLORE A TOPIC',
          intro:
            description ||
            (collection === 'series'
              ? '沿着系列的阅读顺序，逐篇展开。'
              : collection === 'collection'
                ? '围绕主题自由阅读。'
                : '与这个标签相关的公开记录。'),
          icon: collection === 'series' ? 'series' : 'tags',
          tone: 'var(--primary)'
        }
      : (moods[path] ?? moods['/updates'])
  );
  const visualVariant = $derived(path === '/tools' || path === '/resources' ? 'directory' : variant);
  function pageHref(next: number) {
    return queryHref(path, { tag: selected, page: next > 1 ? next : undefined });
  }
</script>

<Metadata {title} description={mood.intro} path={`${path}${page > 1 ? `?page=${page}` : ''}`} />
<svelte:head
  >{#if selected.length}<meta name="robots" content="noindex,follow" />{/if}</svelte:head
>
<main class:projects-page={variant === 'projects'} class="listing" style:--section-tone={mood.tone}>
  {#if collection}<a
      class="collection-back"
      href={collection === 'series' ? '/series' : collection === 'collection' ? '/collections' : '/tags'}
      >← {collection === 'series' ? '全部系列' : collection === 'collection' ? '全部合集' : '全部标签'}</a
    >{/if}<PageHeading
    {title}
    intro={mood.intro}
    eyebrow={mood.eyebrow}
    icon={mood.icon}
  />{#if introContent}{@render introContent()}{/if}{#if isDirectCoverUrl(cover)}<img
      class="collection-cover"
      src={sizedImage(cover, 1200)}
      srcset={imageSrcset(cover)}
      sizes="(max-width:760px) calc(100vw - 48px), 800px"
      alt=""
      width="1200"
      height="500"
    />{/if}
  {#if tags.length}<details class="tag-filter" open={selected.length > 0}>
      <summary
        >按标签筛选 <span>{selected.length ? `已选 ${selected.length} 项` : `${tags.length} 个主题`}</span></summary
      >
      <form method="GET" action={path}>
        <fieldset>
          <legend class="visually-hidden">选择标签</legend>{#each tags as tag}<label class="filter-chip"
              ><input type="checkbox" name="tag" value={tag.id} checked={selected.includes(tag.id)} />{tag.name}</label
            >{/each}
        </fieldset>
        <div class="filter-actions">
          <button class="primary">应用筛选</button>{#if selected.length}<a href={path}>清除筛选</a>{/if}
        </div>
      </form>
    </details>{/if}
  <div class="listing-rule">
    <span>{total} 条公开记录</span><span
      >{collection === 'series'
        ? '按系列阅读顺序'
        : path === '/updates'
          ? '按发布与重要更新时间'
          : '按首次发布时间'}</span
    >
  </div>
  {#if !items.length}<div class="listing-empty" role="status">
      <h2>{page > 1 ? '这一页还没有记录' : selected.length ? '没有符合标签的记录' : '这里还没有公开记录'}</h2>
      <p>
        {page > 1
          ? '试试从第一页继续浏览。'
          : selected.length
            ? '减少筛选条件，看看其他内容。'
            : '新的记录发布后，会出现在这里。'}
      </p>
      {#if page > 1}<a href={pageHref(1)}>返回第一页</a>{:else if selected.length}<a href={path}>清除筛选</a>{:else}<a
          href="/">返回首页</a
        >{/if}
    </div>{:else if visualVariant === 'article'}<ArticleList
      {items}
      demoCovers={demoContentCovers}
    />{:else if visualVariant === 'notes'}<NoteGrid {items} />{:else if visualVariant === 'moments'}<MomentTimeline
      {items}
    />{:else if visualVariant === 'projects'}<DirectoryList
      {items}
      kind="project"
    />{:else if visualVariant === 'directory'}<DirectoryList
      {items}
      kind={path === '/tools' ? 'tool' : 'resource'}
    />{:else}<ArticleList {items} demoCovers={demoContentCovers} />{/if}<Pagination
    class="listing-pagination"
    previous={page > 1 ? pageHref(page - 1) : null}
    next={page * 20 < total ? pageHref(page + 1) : null}
    ><span>第 {page} 页 · 共 {Math.max(1, Math.ceil(total / 20))} 页</span></Pagination
  >
</main>

<style>
  .listing {
    max-width: 1080px;
    margin: auto;
    min-width: 0;
  }
  .collection-back {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin-bottom: 8px;
    font-size: 0.8rem;
    text-decoration: none;
  }
  .collection-cover {
    display: block;
    width: 100%;
    height: auto;
    max-height: 300px;
    object-fit: cover;
    border-radius: 16px;
    margin-bottom: 14px;
  }
  .tag-filter {
    margin: 0 0 14px;
    padding: 4px 16px;
    border-radius: 16px;
    background: var(--content-card);
  }
  summary {
    min-height: 44px;
    padding: 10px 0;
    cursor: pointer;
    color: var(--text);
    font: 0.8rem/1.5 var(--font-display);
  }
  summary::marker {
    color: var(--primary);
  }
  summary span {
    margin-left: 8px;
    color: var(--muted);
    font-size: 0.7rem;
  }
  form {
    padding: 6px 0 12px;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border: 0;
    margin: 0 0 12px;
    padding: 0;
    min-width: 0;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .filter-chip {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0;
    min-height: 44px;
    padding: 7px 10px;
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary) 5%, var(--content-card));
    font-size: 0.78rem;
    cursor: pointer;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .filter-chip input {
    flex: none;
    width: 18px;
    height: 18px;
    min-width: 18px;
    min-height: 18px;
    accent-color: var(--primary);
  }
  .filter-chip:has(input:checked) {
    background: color-mix(in srgb, var(--primary) 12%, var(--content-card));
    color: var(--focus);
  }
  .filter-actions {
    display: flex;
    align-items: center;
    gap: 16px;
    font-size: 0.78rem;
  }
  .filter-actions button {
    font-size: inherit;
    border-radius: 10px;
  }
  .filter-actions a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
  .listing-rule {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 4px 0 12px;
    color: var(--muted);
    font: 0.78rem/1.5 var(--font-display);
  }
  .listing :global(.content-list) {
    max-width: none;
  }
  .listing :global(.moments.content-list) {
    border-top: 0;
  }
  .listing :global(.moments.content-list li) {
    padding: 15px 16px;
  }
  .listing-empty {
    padding: 24px 20px;
    margin: 0;
    border-radius: 16px;
    background: var(--content-card);
  }
  .listing-empty h2 {
    font-size: 1.14rem;
  }
  .listing-empty p {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .listing-empty a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 0.78rem;
  }
  .listing :global(.listing-pagination) {
    display: flex;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    gap: 16px;
    margin: 18px 0 0;
    padding: 8px 12px;
    border-radius: 16px;
    background: var(--content-card);
    font-size: 0.78rem;
  }
  .listing :global(.listing-pagination > a) {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 8px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    text-decoration: none;
  }
  @media (max-width: 760px) {
    .listing-rule {
      font-size: 0.7rem;
    }
    .listing :global(.listing-pagination) {
      gap: 8px;
    }
  }
</style>
