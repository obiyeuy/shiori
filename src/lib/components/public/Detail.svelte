<script lang="ts">
  import { sizedImage, imageSrcset } from '$lib/presentation/images';
  import { readingMinutes } from '$lib/content/public';
  import { coverUrlFor, dateLabel as date, statusLabel } from './listing-utils';
  import type { PublicDetailNavigation } from '$lib/content/public';
  import Comments from './Comments.svelte';
  import type { GiscusConfig } from '$lib/server/giscus';
  import NavIcon from './NavIcon.svelte';
  import Metadata from './Metadata.svelte';
  import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
  import ReadingContext from './ReadingContext.svelte';
  import ReadingProgress from './ReadingProgress.svelte';
  import { decorateHeadings } from './reading-context';
  import { publicHref, publicLabels, publicPaths, type PublicRow } from '$lib/content/public';
  let {
    item,
    giscus = null,
    navigation
  }: { item: PublicRow; giscus?: GiscusConfig | null; navigation: PublicDetailNavigation } = $props();
  const readingHtml = $derived(decorateHeadings(item.rendered_html));
  const text = (key: string) => (typeof item.payload[key] === 'string' ? String(item.payload[key]) : '');
  const readingTime = $derived(readingMinutes(item.body_text ?? ''));
  const tags = $derived((item.tag_names ?? []).filter((tag) => tag.trim()));
  const coverUrl = $derived(coverUrlFor(item.payload));
  const coverSize = $derived.by(() => {
    const { coverWidth: width, coverHeight: height } = item.payload;
    if (typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) return { width, height };
    return text('cover') ? item.media_dimensions?.[text('cover')] : undefined;
  });
  const updated = $derived(
    !!item.update_at && new Date(item.update_at).getTime() > new Date(item.first_published_at).getTime()
  );
</script>

<Metadata
  title={item.title || item.summary || publicLabels[item.type]}
  description={item.summary}
  path={publicHref(item.type, item.slug)}
  type={['article', 'note', 'moment'].includes(item.type) ? 'article' : 'website'}
  image={coverUrl}
/>
{#if item.type === 'article'}<ReadingProgress contentId={item.content_id} />{/if}
<main class={`detail-main detail-${item.type}`}>
  <div class="article-topline">
    <a class="back" href={`/${publicPaths[item.type]}`}>← 返回{publicLabels[item.type]}</a><a href="/updates"
      >全部记录</a
    >
  </div>
  <article class="article-sheet">
    <header class="article-header">
      <h1>{item.title || item.summary || publicLabels[item.type]}</h1>
      <div class="article-meta">
        <span><NavIcon name={publicPaths[item.type]} size={13} />{publicLabels[item.type]}</span>
        <span><NavIcon name="calendar" size={13} />{date(item.first_published_at)}</span>
        <span><NavIcon name="clock" size={13} />{readingTime} 分钟</span>
        {#if updated}<span class="updated">更新于 {date(item.update_at!)}</span>{/if}
      </div>
      {#if item.summary}<p class="article-lede">{item.summary}</p>{/if}
      {#if tags.length}<div class="article-tags" aria-label="标签">
          {#each tags as tag}<a href={`/tags/${encodeURIComponent(tag)}`}>#{tag}</a>{/each}
        </div>{/if}
    </header>
    {#if coverUrl}<img
        class="cover"
        src={sizedImage(coverUrl, 1200)}
        srcset={imageSrcset(coverUrl)}
        sizes="(max-width:760px) calc(100vw - 48px), 800px"
        alt={item.title || '内容封面'}
        loading="eager"
        decoding="async"
        width={coverSize?.width}
        height={coverSize?.height}
      />{/if}
    {#if ['tool', 'resource', 'project'].includes(item.type)}<section class="content-facts" aria-label="内容信息">
        {#if text('description')}<p>{text('description')}</p>{/if}
        {#if item.type === 'tool'}<p>状态：{statusLabel(text('toolStatus'), 'tool') || '未标记'}</p>
          {#if text('toolStatus') === 'available' && text('toolUrl')}<a href={text('toolUrl')} rel="noopener noreferrer"
              >打开工具 ↗</a
            >{:else}<p>{text('unavailableReason')}</p>
            <button disabled>暂不可打开</button>{/if}{/if}
        {#if item.type === 'project'}<p>作品状态：{statusLabel(text('projectStatus'))}</p>
          <div class="actions">
            {#if text('demoUrl')}<a href={text('demoUrl')} rel="noopener noreferrer">演示 ↗</a
              >{/if}{#if text('codeUrl')}<a href={text('codeUrl')} rel="noopener noreferrer">源码 ↗</a>{/if}
          </div>{/if}
        {#if item.type === 'resource'}<p>
            来源：<a href={text('sourceUrl')} rel="noopener noreferrer">{text('sourceName')} ↗</a>{text(
              'sourceUrl'
            ).startsWith('http:')
              ? '（非加密链接）'
              : ''}
          </p>{/if}
      </section>{/if}
    <ReadingContext mode="outline" html={readingHtml} currentId={item.content_id} {navigation} />
    <div id="reading-body" class="reading-panel"><MarkdownPreview html={readingHtml} /></div>
  </article>
  {#if item.type === 'article' && (navigation.previous || navigation.next || navigation.series?.previous || navigation.series?.next)}
    <nav class="article-neighbors" aria-label="上下篇文章">
      {#each [{ label: '上一篇', item: navigation.series?.previous ?? navigation.previous }, { label: '下一篇', item: navigation.series?.next ?? navigation.next }] as entry}
        {#if entry.item}<a href={publicHref(entry.item.type, entry.item.slug)}
            ><span>{entry.label}</span><strong>{entry.item.title || entry.item.summary}</strong></a
          >{/if}
      {/each}
    </nav>
  {/if}
  <ReadingContext
    mode="related"
    showNearby={item.type !== 'article'}
    html={readingHtml}
    currentId={item.content_id}
    {navigation}
  />
  {#if item.payload.commentsEnabled === true}{#key JSON.stringify([item.content_id, giscus])}<div class="comments-card">
        <Comments config={giscus} contentId={item.content_id} />
      </div>{/key}{/if}
</main>

<style>
  .detail-main {
    max-width: var(--reading-max);
    margin: auto;
    min-width: 0;
    font-family: var(--font-display);
  }
  .article-topline {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    margin-bottom: 12px;
    font-size: 0.78rem;
  }
  .article-topline a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--muted);
    text-decoration: none;
  }
  .article-topline a:hover {
    color: var(--primary);
  }
  .article-sheet {
    padding: 24px 26px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .article-header {
    padding-bottom: 22px;
    margin-bottom: 24px;
    border-bottom: 1px solid color-mix(in srgb, var(--primary) 10%, var(--content-card));
  }
  .article-header h1 {
    position: relative;
    margin: 0;
    padding-left: 14px;
    font: 700 1.5rem/1.4 var(--font-display);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  .article-header h1::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.32em;
    width: 3px;
    height: 22px;
    background: var(--primary);
    border-radius: 99px;
  }
  .article-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px 14px;
    margin-top: 14px;
    color: var(--muted);
    font: 0.78rem/1.5 var(--font-display);
  }
  .article-meta span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .article-meta :global(svg) {
    box-sizing: content-box;
    padding: 4px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
    color: var(--primary);
  }
  .updated {
    flex-basis: 100%;
    font-size: 0.7rem;
  }
  .article-lede {
    margin: 12px 0 0;
    color: var(--muted);
    font: 0.8rem/1.65 var(--font-display);
  }
  .article-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 12px;
  }
  .article-tags a {
    padding: 2px 7px;
    border-radius: 6px;
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
    text-decoration: none;
    transition:
      color 0.15s ease,
      background-color 0.15s ease;
  }
  .article-tags a:hover,
  .article-tags a:focus-visible {
    background: color-mix(in srgb, var(--primary) 14%, var(--content-card));
    color: var(--primary);
  }
  .article-sheet :global(.reading-context) {
    margin: 0 0 20px;
  }
  .article-sheet :global(.outline) {
    padding: 0 14px;
    background: color-mix(in srgb, var(--primary) 5%, var(--content-card));
  }
  .cover {
    display: block;
    width: 100%;
    max-width: 100%;
    height: auto;
    border-radius: 12px;
    margin-bottom: 24px;
  }
  .reading-panel {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .article-neighbors {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 14px;
  }
  .article-neighbors a {
    min-width: 0;
    display: grid;
    gap: 7px;
    padding: 16px;
    border-radius: 16px;
    background: var(--content-card);
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  .article-neighbors span {
    color: var(--muted);
    font: 0.75rem/1.5 var(--font-display);
  }
  .article-neighbors strong {
    color: var(--text);
    font: 600 0.9rem/1.5 var(--font-display);
  }
  .article-neighbors a:hover strong {
    color: var(--primary);
  }
  .content-facts {
    display: grid;
    gap: 10px;
    padding: 16px;
    margin: 0 0 24px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--primary) 6%, var(--content-card));
    font-size: 0.8rem;
  }
  .content-facts p {
    margin: 0;
    line-height: 1.7;
  }
  .content-facts a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    overflow-wrap: anywhere;
  }
  .content-facts .actions {
    gap: 16px;
  }
  .content-facts button {
    justify-self: start;
  }
  .comments-card {
    margin-top: 14px;
    padding: 20px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .comments-card :global(section) {
    margin: 0;
    border: 0;
    padding: 0;
  }
  .comments-card :global(h2) {
    font-size: 1.14rem;
  }
  .comments-card :global(p) {
    font-size: 0.8rem;
  }
  @media (min-width: 951px) {
    .article-sheet :global(.reading-context) {
      display: none;
    }
  }
  @media (max-width: 760px) {
    .article-neighbors {
      grid-template-columns: minmax(0, 1fr);
    }
    .article-sheet {
      padding: 20px 16px;
    }
    .article-header h1 {
      font-size: 1.3rem;
    }
    .article-header {
      margin-bottom: 20px;
      padding-bottom: 18px;
    }
    .article-meta {
      gap: 8px 12px;
    }
    .comments-card {
      padding: 18px 16px;
    }
  }
</style>
