<script lang="ts">
  import { formatDate } from '$lib/presentation/format';
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import { searchPageHref } from '$lib/components/public/search-layout';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import PageHeading from '$lib/components/public/PageHeading.svelte';
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import SearchHighlight from '$lib/components/public/SearchHighlight.svelte';
  import { focusSearchShortcut } from '$lib/components/public/search-shortcut';
  import { publicHref, publicLabels, publicPaths, type PublicType } from '$lib/content/public';
  let { data } = $props();
  let searchInput: HTMLInputElement;
  const selectedCount = $derived(data.input.type.length + data.input.tag.length);
  function pageHref(page: number) {
    return searchPageHref(data.input, page);
  }
</script>

<svelte:window onkeydown={(event) => focusSearchShortcut(event, searchInput)} />
<Metadata title="搜索" description="按关键词、类型和标签搜索公开内容。" path={pageHref(data.result.page)} />
<svelte:head><meta name="robots" content="noindex,follow" /></svelte:head>
<main class="search-page search-workspace">
  <PageHeading
    title="搜索公开内容"
    eyebrow="FIND SOMETHING"
    intro="按关键词、类型和标签找到值得回看的记录。"
    icon="search"
  />
  <form method="GET" action="/search" class="search-filters">
    <div class="query-row">
      <label
        >关键词<input
          bind:this={searchInput}
          name="q"
          type="search"
          value={data.input.q}
          maxlength="100"
          placeholder="输入想找的关键词"
          aria-keyshortcuts="/"
        /></label
      ><button class="primary"><NavIcon name="search" size={16} />搜索</button>
    </div>
    <details class="filter-disclosure" open={selectedCount > 0}>
      <summary>更多筛选 <span>{selectedCount ? `已选 ${selectedCount} 项` : '按类型与标签缩小范围'}</span></summary>
      <div class="filter-row">
        <fieldset>
          <legend>内容类型</legend>{#each Object.entries(publicLabels) as [type, label]}<label class="check"
              ><input
                type="checkbox"
                name="type"
                value={type}
                checked={data.input.type.includes(type)}
                onchange={(event) => event.currentTarget.form?.requestSubmit()}
              />{label}</label
            >{/each}
        </fieldset>
        {#if data.tags.length}<fieldset>
            <legend>标签</legend>{#each data.tags as tag}<label class="check"
                ><input
                  type="checkbox"
                  name="tag"
                  value={tag.id}
                  checked={data.input.tag.includes(tag.id)}
                  onchange={(event) => event.currentTarget.form?.requestSubmit()}
                />{tag.name}</label
              >{/each}
          </fieldset>{/if}
        <div class="filter-actions">
          <button class="apply-filters">应用筛选</button>{#if selectedCount}<a
              class="clear-filters"
              href={searchPageHref({ q: data.input.q, type: [], tag: [] }, 1)}>清除筛选，保留关键词</a
            >{/if}
        </div>
      </div>
    </details>
  </form>
  <section class="search-results" aria-label="搜索结果">
    {#if data.result.error}<div class="search-empty">
        <p role="alert" class="error">{data.result.error}</p>
        <a href={pageHref(data.result.page)}>保留条件重试</a>
      </div>
    {:else if !data.result.terms.length}<div class="search-empty">
        <span class="empty-icon"><NavIcon name="search" size={26} /></span>
        <h2>从一个关键词开始</h2>
        <p>搜索公开的文章、笔记、动态、作品、工具和资源；也可以先按主题浏览。</p>
        <div class="empty-actions"><a href="/tags">浏览标签</a><a href="/series">浏览系列</a></div>
      </div>
    {:else}<p class="result-count" role="status">共 {data.result.total} 条记录</p>
      {#if !data.result.items.length}<div class="search-empty">
          <h2>{data.result.page > 1 ? '已超出最后一页' : '没有找到匹配内容'}</h2>
          <p>关键词和筛选条件已保留，可以换个词或减少筛选后重试。</p>
          {#if data.result.page > 1}<a href={pageHref(1)}>返回第一页</a>{/if}
        </div>
      {:else}<ol>
          {#each data.result.items as item (item.version_id)}
            <li>
              <a class="result-title" href={publicHref(item.type as PublicType, item.slug)}
                ><h2>
                  <SearchHighlight
                    text={item.title || item.summary || publicLabels[item.type]}
                    terms={data.result.terms}
                  />
                </h2></a
              >
              <p class="result-meta">
                <span><NavIcon name={publicPaths[item.type]} size={12} />{publicLabels[item.type]}</span><span
                  ><NavIcon name="calendar" size={12} />{formatDate(item.first_published_at)}</span
                ><span><NavIcon name="clock" size={12} />{item.reading_minutes} 分钟</span>
              </p>
              <p class="result-snippet"><SearchHighlight text={item.snippet} terms={data.result.terms} /></p>
            </li>
          {/each}
        </ol>{/if}
      {#if data.result.page > 1 || (data.result.total !== null && data.result.page * 20 < data.result.total)}<Pagination
          class="search-pagination"
          label="搜索分页"
          previous={data.result.page > 1 ? pageHref(data.result.page - 1) : null}
          next={data.result.total !== null && data.result.page * 20 < data.result.total
            ? pageHref(data.result.page + 1)
            : null}><span>第 {data.result.page} 页</span></Pagination
        >{/if}
    {/if}
  </section>
</main>

<style>
  .search-page {
    max-width: 1080px;
    margin: auto;
    min-width: 0;
  }
  .search-filters {
    padding: 16px 20px;
    border-radius: 16px;
    background: var(--content-card);
    margin-bottom: 14px;
  }
  .query-row {
    display: flex;
    gap: 10px;
    align-items: end;
  }
  .query-row label {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 0.8rem;
  }
  .query-row input {
    min-height: 44px;
    background: color-mix(in srgb, var(--primary) 4%, var(--content-card));
    border: 1px solid var(--card-line);
    border-radius: 10px;
    font-size: 0.8rem;
  }
  .query-row button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 0.8rem;
    border-radius: 10px;
    font-weight: 600;
  }
  .filter-disclosure {
    margin-top: 12px;
    border-top: 1px solid var(--card-line);
  }
  summary {
    min-height: 44px;
    padding: 12px 0 4px;
    font-size: 0.8rem;
    cursor: pointer;
  }
  summary::marker {
    color: var(--primary);
  }
  summary span {
    margin-left: 8px;
    font-size: 0.7rem;
    color: var(--muted);
  }
  .filter-row {
    display: grid;
    gap: 12px;
    margin-top: 14px;
  }
  fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  legend {
    padding: 0 0 8px;
    color: var(--muted);
    font-size: 0.78rem;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 7px 10px;
    margin: 0;
    border-radius: 8px;
    background: color-mix(in srgb, var(--primary) 5%, var(--content-card));
    font-size: 0.78rem;
    cursor: pointer;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .check input {
    flex: none;
    width: 18px;
    height: 18px;
    min-width: 18px;
    min-height: 18px;
    accent-color: var(--primary);
  }
  .check:has(input:checked) {
    background: color-mix(in srgb, var(--primary) 12%, var(--content-card));
    color: var(--focus);
  }
  .filter-actions {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    font-size: 0.78rem;
  }
  .apply-filters {
    font-size: inherit;
  }
  .clear-filters {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .result-count {
    margin: 16px 0 12px;
    color: var(--muted);
    font-size: 0.78rem;
  }
  ol {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 14px;
  }
  li {
    min-width: 0;
    padding: 15px 16px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .result-title {
    display: flex;
    gap: 9px;
    color: var(--text);
    text-decoration: none;
  }
  .result-title::before {
    content: '';
    flex: none;
    width: 3px;
    height: 16px;
    margin-top: 5px;
    border-radius: 99px;
    background: var(--primary);
  }
  .result-title h2 {
    margin: 0;
    font: 700 1.14rem/1.38 var(--font-display);
    overflow-wrap: anywhere;
  }
  .result-title:hover {
    color: var(--primary);
  }
  .result-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 7px 12px;
    margin: 10px 0 0;
    color: var(--muted);
    font: 0.78rem/1.5 var(--font-display);
  }
  .result-meta span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .result-meta :global(svg) {
    box-sizing: content-box;
    padding: 3px;
    border-radius: 7px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
  }
  .result-snippet {
    margin: 9px 0 0;
    color: var(--muted);
    font: 0.8rem/1.65 var(--font-display);
    overflow-wrap: anywhere;
  }
  .search-empty {
    padding: 24px 20px;
    border-radius: 16px;
    background: var(--content-card);
  }
  .empty-icon {
    display: inline-grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    color: var(--primary);
    margin-bottom: 14px;
  }
  .search-empty h2 {
    font-size: 1.14rem;
    margin-bottom: 10px;
  }
  .search-empty p {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .empty-actions {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
  .search-empty a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 0.78rem;
  }
  :global(.search-pagination) {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 16px;
    padding: 8px 12px;
    margin-top: 18px;
    border-radius: 16px;
    background: var(--content-card);
    font-size: 0.78rem;
  }
  :global(.search-pagination > a) {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    padding: 8px 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--primary) 8%, var(--content-card));
    text-decoration: none;
  }
  @media (max-width: 760px) {
    .search-filters {
      padding: 15px 16px;
    }
    ol {
      gap: 10px;
    }
    .query-row button {
      padding-inline: 12px;
    }
  }
</style>
