<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { queryHref } from '$lib/presentation/query';
  import { formatDateTime } from '$lib/presentation/format';
  import Select from '$lib/components/ui/Select.svelte';
  import { publicLabels, publicHref, type PublicType } from '$lib/content/public';
  let { data, form } = $props();
  const editingLabels = { changed: '有未发布修改', same: '与公开版一致', draft: '未发布草稿' } as const;
  const scheduleLabels = { pending: '排期中', running: '执行中', retrying: '等待重试', failed: '排期失败' } as const;
  const statusLabel = (item: { public_version_id: string | null; first_published_at: string | null }) =>
    item.public_version_id ? '已公开' : item.first_published_at ? '已撤回' : '草稿';
  const typeLabel = (type: string) => publicLabels[type as PublicType] ?? type;
  const date = (value: Date | string | null) => formatDateTime(value, { year: undefined }, '尚未保存');
  const excerpt = (text: string) =>
    text
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[`#>*_~|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const advancedFilters = $derived(
    !!(data.filter.editing || data.filter.schedule || data.filter.tags.length || data.filter.archived !== 'no')
  );
  const activeFilters = $derived(!!(data.filter.q || data.filter.type || data.filter.published || advancedFilters));
  const filterCount = $derived(
    Number(!!data.filter.editing) +
      Number(!!data.filter.schedule) +
      Number(data.filter.archived !== 'no') +
      data.filter.tags.length
  );
  function statusHref(published: string) {
    return queryHref('', { ...data.filter, tags: undefined, tag: data.filter.tags, page: 1, published });
  }
  function pageHref(page: number) {
    return queryHref('', { ...data.filter, tags: undefined, tag: data.filter.tags, page });
  }
</script>

<svelte:head><title>内容库 · 站长工作台</title></svelte:head>

<main class="content-page workspace-page">
  <PageHeading title="内容库" eyebrow="CONTENT LIBRARY" description="找到一篇内容，继续写作或管理发布。">
    {#snippet actions()}<form class="create-form" method="post" action="?/create">
        <label class="sr-only" for="create-type">新建内容类型</label>
        <Select id="create-type" name="type"
          >{#each Object.entries(publicLabels) as [value, label]}<option {value}>{label}</option>{/each}</Select
        >
        <button class="primary" type="submit"
          ><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>新建内容</button
        >
      </form>{/snippet}
  </PageHeading>

  <Notice error={form?.error} success={form?.success} />

  <section class="library" aria-labelledby="results-title">
    <h2 id="results-title" class="sr-only">内容列表</h2>
    <div class="library-toolbar">
      <nav class="status-tabs" aria-label="公开状态">
        <a
          class:current={!data.filter.published}
          aria-current={!data.filter.published ? 'page' : undefined}
          href={statusHref('')}>全部内容</a
        >
        <a
          class:current={data.filter.published === 'no'}
          aria-current={data.filter.published === 'no' ? 'page' : undefined}
          href={statusHref('no')}>草稿与撤回</a
        >
        <a
          class:current={data.filter.published === 'yes'}
          aria-current={data.filter.published === 'yes' ? 'page' : undefined}
          href={statusHref('yes')}>已公开</a
        >
      </nav>
      <form class="filters" method="get">
        {#if data.filter.published}<input type="hidden" name="published" value={data.filter.published} />{/if}
        <div class="search-row">
          <label class="search-field"
            ><span class="sr-only">关键词</span><svg aria-hidden="true" viewBox="0 0 24 24"
              ><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg
            ><input
              type="search"
              name="q"
              value={data.filter.q}
              maxlength="100"
              placeholder="搜索标题、摘要或正文"
            /></label
          >
          <Field label="内容类型" labelHidden class="type-filter"
            >{#snippet children(control)}<Select {...control} name="type" value={data.filter.type ?? ''}
                ><option value="">全部类型</option>{#each Object.entries(publicLabels) as [value, label]}<option {value}
                    >{label}</option
                  >{/each}</Select
              >{/snippet}</Field
          >
          <button class="search-submit" type="submit">搜索</button>
        </div>
        <details class="advanced-filters" open={advancedFilters}>
          <summary
            >高级筛选 {#if filterCount}<span class="filter-count">{filterCount}</span>{/if}<svg
              aria-hidden="true"
              viewBox="0 0 24 24"><path d="m8 10 4 4 4-4" /></svg
            ></summary
          >
          <div class="advanced-body">
            <div class="filter-grid">
              <Field label="编辑状态"
                >{#snippet children(control)}<Select {...control} name="editing" value={data.filter.editing ?? ''}
                    ><option value="">全部编辑状态</option><option value="changed">有未发布修改</option><option
                      value="same">与公开版一致</option
                    ><option value="draft">未发布草稿</option></Select
                  >{/snippet}</Field
              >
              <Field label="排期"
                >{#snippet children(control)}<Select {...control} name="schedule" value={data.filter.schedule ?? ''}
                    ><option value="">全部排期</option><option value="none">无活动排期</option><option value="pending"
                      >待执行</option
                    ><option value="running">执行中</option><option value="retrying">重试中</option><option
                      value="failed">失败</option
                    ></Select
                  >{/snippet}</Field
              >
              <Field label="归档"
                >{#snippet children(control)}<Select {...control} name="archived" value={data.filter.archived ?? 'no'}
                    ><option value="no">未归档</option><option value="yes">已归档</option><option value="all"
                      >全部内容</option
                    ></Select
                  >{/snippet}</Field
              >
            </div>
            {#if data.tags.length}<fieldset>
                <legend>标签 <span>任一匹配</span></legend>
                <div class="tag-list">
                  {#each data.tags as tag}<label class="check"
                      ><input
                        type="checkbox"
                        name="tag"
                        value={tag.id}
                        checked={data.filter.tags.includes(tag.id)}
                      />{tag.name}</label
                    >{/each}
                </div>
              </fieldset>{/if}
            <div class="filter-actions">
              <button class="search-submit" type="submit">应用筛选</button><a href="/workspace/content">重置全部条件</a>
            </div>
          </div>
        </details>
      </form>
    </div>

    <div class="results-heading">
      <p class="results-count">{activeFilters ? '找到' : '共'} {data.total} 条内容</p>
      {#if activeFilters}<a class="clear-filters" href="/workspace/content">清除筛选</a>{/if}
    </div>
    {#if data.items.length}
      <div class="content-list">
        {#each data.items as item}
          <article class="content-row">
            <div class="content-main">
              <div class="item-kicker">
                <span class="type-label">{typeLabel(item.type)}</span
                >{#if item.title === '未命名内容' && item.type !== 'moment'}<span class="missing-title">标题待补充</span
                  >{/if}{#if item.archived}<span>已归档</span>{/if}{#if item.schedule_status}<a
                    class:failed={item.schedule_status === 'failed'}
                    class="schedule-label"
                    href={`/workspace/schedules/${item.schedule_id}`}
                    >{scheduleLabels[item.schedule_status as keyof typeof scheduleLabels] ?? item.schedule_status}</a
                  >{/if}
              </div>
              <h3>
                <a href={`/workspace/content/${item.id}/edit`} title={item.title}
                  >{item.title === '未命名内容' ? `未命名${typeLabel(item.type)}` : item.title}</a
                >
              </h3>
              <p class="item-excerpt" class:empty={!item.excerpt}>
                {item.excerpt ? excerpt(item.excerpt) : '还没有正文，打开编辑器开始写作。'}
              </p>
              <p class="item-meta">
                <span
                  >{item.updated_at ? '最后编辑' : '新建草稿'}
                  <time datetime={item.updated_at ? new Date(item.updated_at).toISOString() : undefined}
                    >{date(item.updated_at)}</time
                  ></span
                >{#if item.revision}<span>修订 {item.revision}</span>{/if}
              </p>
            </div>
            <div class="item-status">
              <span
                class:published={!!item.public_version_id}
                class:withdrawn={!item.public_version_id && !!item.first_published_at}
                class="state-label"><i aria-hidden="true"></i>{statusLabel(item)}</span
              >{#if item.public_version_id}<span class:changed={item.editing === 'changed'} class="editing-label"
                  >{editingLabels[item.editing as keyof typeof editingLabels] ?? item.editing}</span
                >{/if}
            </div>
            <footer class="item-actions">
              <a class="edit-link" href={`/workspace/content/${item.id}/edit`}
                >继续编辑<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14m-5-5 5 5-5 5" /></svg></a
              >
              <div class="secondary-actions">
                <a class="publish-link" href={`/workspace/content/${item.id}/publish`}>发布管理</a>
                <details class="more-actions">
                  <summary
                    aria-label={`更多操作：${item.title === '未命名内容' ? `未命名${typeLabel(item.type)}` : item.title}`}
                    >更多<svg aria-hidden="true" viewBox="0 0 24 24"><path d="m8 10 4 4 4-4" /></svg></summary
                  >
                  <div class="action-menu">
                    {#if item.public_version_id && item.slug}<a
                        href={publicHref(item.type as PublicType, item.slug)}
                        target="_blank"
                        rel="noopener noreferrer">查看公开页 ↗</a
                      >{/if}{#if item.schedule_id}<a href={`/workspace/schedules/${item.schedule_id}`}>处理排期</a
                      >{/if}{#if item.first_published_at}<p>首次公开<br />{date(item.first_published_at)}</p>{/if}
                    <form method="post" action="?/archive">
                      <input type="hidden" name="id" value={item.id} /><input
                        type="hidden"
                        name="archived"
                        value={item.archived ? 'no' : 'yes'}
                      /><button type="submit">{item.archived ? '取消归档' : '归档内容'}</button>
                    </form>
                  </div>
                </details>
              </div>
            </footer>
          </article>
        {/each}
      </div>
    {:else}
      <div class="empty-state">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6zM14 3v4h4M9 11h6M9 15h4" /></svg>
        <h3>{activeFilters ? '没有找到匹配内容' : '从第一篇草稿开始'}</h3>
        <p>{activeFilters ? '试试更短的关键词，或减少筛选条件。' : '选择右上方的内容类型，开启新的写作。'}</p>
        {#if activeFilters}<a class="edit-link" href="/workspace/content">清除筛选</a>{/if}
      </div>
    {/if}
    <Pagination
      class="pagination"
      label="内容分页"
      previous={data.page > 1 ? pageHref(data.page - 1) : null}
      next={data.page * 20 < data.total ? pageHref(data.page + 1) : null}
      previousLabel="← 上一页"
      nextLabel="下一页 →"><span>第 {data.page} / {Math.max(1, Math.ceil(data.total / 20))} 页</span></Pagination
    >
  </section>
</main>

<style>
  .content-page {
    max-width: 1180px !important;
    min-width: 0;
  }
  .create-form {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
  }
  .create-form :global(.ui-select) {
    width: 108px;
  }
  .create-form button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    white-space: nowrap;
    padding-inline: 16px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    flex-shrink: 0;
  }
  .library {
    min-width: 0;
  }
  .library-toolbar {
    padding: 0 24px;
  }
  .status-tabs {
    display: flex;
    gap: 28px;
    border-bottom: 1px solid var(--line);
    overflow-x: auto;
  }
  .status-tabs a {
    display: flex;
    align-items: center;
    min-height: 58px;
    padding: 10px 0;
    border-bottom: 2px solid transparent;
    margin-bottom: -1px;
    color: var(--muted);
    font-size: 0.84rem;
    text-decoration: none;
    white-space: nowrap;
  }
  .status-tabs a.current {
    color: var(--focus);
    border-color: var(--primary);
    font-weight: 700;
  }
  .filters {
    padding: 20px 0 0;
  }
  .search-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 140px auto;
    gap: 10px;
  }
  .search-field {
    position: relative;
    margin: 0;
  }
  .search-field svg {
    position: absolute;
    left: 13px;
    top: 14px;
    color: var(--muted);
  }
  .search-field input {
    padding-left: 40px;
    background: var(--surface-raised);
    border-color: var(--border);
  }
  .content-page :global(.type-filter) {
    margin: 0;
  }
  .search-submit {
    padding-inline: 22px;
    background: var(--soft);
    border-color: var(--line);
    color: var(--focus);
    font-weight: 700;
  }
  .advanced-filters {
    margin-top: 8px;
  }
  .advanced-filters > summary {
    display: flex;
    align-items: center;
    gap: 8px;
    width: fit-content;
    min-height: 44px;
    color: var(--muted);
    font-size: 0.75rem;
    cursor: pointer;
    list-style: none;
  }
  .advanced-filters > summary::-webkit-details-marker,
  .more-actions > summary::-webkit-details-marker {
    display: none;
  }
  .advanced-filters[open] > summary svg {
    transform: rotate(180deg);
  }
  .filter-count {
    display: grid;
    place-items: center;
    min-width: 19px;
    height: 19px;
    padding-inline: 4px;
    border-radius: 5px;
    background: var(--soft);
    color: var(--focus);
    font: 0.65rem var(--font-mono);
  }
  .advanced-body {
    padding: 8px 0 20px;
  }
  .filter-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .filter-grid label {
    margin: 0;
    gap: 7px;
    color: var(--muted);
  }
  fieldset {
    margin: 16px 0 0;
    padding: 12px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  legend {
    font-size: 0.78rem;
  }
  legend span {
    margin-left: 8px;
    color: var(--muted);
    font-size: 0.7rem;
  }
  .tag-list {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
  }
  .tag-list label.check {
    margin: 0;
    font-size: 0.78rem;
  }
  .filter-actions {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-top: 12px;
  }
  .filter-actions a {
    font-size: 0.75rem;
    text-decoration: none;
  }
  .results-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 16px;
    margin: 8px 24px 0;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }
  .content-page .results-count {
    margin: 0;
    color: var(--muted);
    font-size: 0.76rem;
    line-height: 1.6;
    font-weight: 400;
  }
  .clear-filters {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--focus);
    font-size: 0.75rem;
    text-decoration: none;
  }
  .content-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 144px 142px;
    align-items: center;
    gap: 24px;
    padding: 22px 24px;
    border-bottom: 1px solid var(--line);
    transition: background 0.18s ease;
    min-width: 0;
  }
  .content-row:hover {
    background: var(--surface);
  }
  .content-main {
    min-width: 0;
  }
  .item-kicker {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    min-height: 20px;
    color: var(--muted);
    font-size: 0.68rem;
  }
  .type-label {
    color: var(--muted);
  }
  .missing-title {
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: var(--warning);
  }
  .schedule-label {
    color: var(--focus);
    text-decoration: none;
  }
  .schedule-label.failed {
    color: var(--error);
  }
  .content-row h3 {
    margin: 6px 0;
    font-size: 1.04rem !important;
    line-height: 1.45;
  }
  .content-row h3 a {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    color: var(--text);
    text-decoration: none;
  }
  .content-row h3 a:hover {
    color: var(--focus);
  }
  .item-excerpt {
    margin: 0;
    color: var(--muted);
    font-size: 0.77rem !important;
    line-height: 1.6;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .item-excerpt.empty {
    font-style: normal;
  }
  .item-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 0.66rem !important;
    line-height: 1.5;
  }
  .item-meta time {
    font-family: var(--font-mono);
    font-size: 0.63rem;
  }
  .item-status {
    display: grid;
    justify-items: start;
    gap: 7px;
    align-content: center;
  }
  .state-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 5px;
    background: var(--soft);
    color: var(--muted);
    font-size: 0.71rem;
    white-space: nowrap;
  }
  .state-label i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
  .state-label.published {
    background: color-mix(in srgb, var(--success) 9%, var(--surface-raised));
    color: var(--success);
  }
  .state-label.withdrawn {
    color: var(--warning);
  }
  .editing-label {
    color: var(--muted);
    font-size: 0.68rem;
  }
  .editing-label.changed {
    color: var(--warning);
  }
  .item-actions {
    display: grid;
    justify-items: stretch;
    gap: 4px;
    min-width: 0;
  }
  .edit-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    min-height: 44px;
    padding: 7px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--surface-raised);
    color: var(--focus);
    font-size: 0.77rem;
    font-weight: 700;
    text-decoration: none;
  }
  .edit-link:hover {
    border-color: var(--primary);
    background: var(--soft);
  }
  .secondary-actions {
    display: flex;
    justify-content: space-between;
    gap: 10px;
  }
  .publish-link,
  .more-actions > summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    color: var(--muted);
    font-size: 0.68rem;
    text-decoration: none;
    white-space: nowrap;
  }
  .publish-link:hover,
  .more-actions > summary:hover {
    color: var(--focus);
  }
  .more-actions {
    position: relative;
  }
  .more-actions > summary {
    cursor: pointer;
    list-style: none;
    gap: 2px;
  }
  .more-actions > summary svg {
    width: 14px;
    height: 14px;
  }
  .action-menu {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    z-index: 4;
    min-width: 180px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
  }
  .action-menu a,
  .action-menu button {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 44px;
    padding: 8px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    text-decoration: none;
    text-align: left;
    font-size: 0.75rem !important;
  }
  .action-menu a:hover,
  .action-menu button:hover {
    background: var(--soft);
  }
  .action-menu p {
    margin: 0;
    padding: 8px 10px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: 0.68rem !important;
  }
  .empty-state {
    padding: 64px 24px;
    text-align: center;
  }
  .empty-state > svg {
    width: 36px;
    height: 36px;
    margin-bottom: 14px;
    color: var(--muted);
  }
  .empty-state h3 {
    margin: 0 0 8px;
  }
  .empty-state p {
    color: var(--muted);
  }
  .empty-state .edit-link {
    margin-top: 8px;
  }
  :global(.pagination) {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 20px;
    min-height: 68px;
    padding: 12px 24px;
    color: var(--muted);
    font-size: 0.72rem;
  }
  :global(.pagination) > :global(a) {
    display: flex;
    align-items: center;
    min-height: 44px;
    text-decoration: none;
  }
  @media (max-width: 1150px) {
    .content-row {
      grid-template-columns: minmax(0, 1fr) 120px;
      gap: 16px;
    }
    .item-status {
      grid-column: 1;
      grid-row: 2;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .item-actions {
      grid-column: 2;
      grid-row: 1/3;
    }
    .content-row h3 {
      font-size: 0.98rem !important;
    }
  }
  @media (max-width: 700px) {
    .create-form {
      width: 100%;
    }
    .create-form :global(.ui-select) {
      flex: 1;
      width: auto;
    }
    .create-form button {
      flex: 1;
    }
    .library-toolbar {
      padding-inline: 16px;
    }
    .status-tabs {
      gap: 24px;
    }
    .status-tabs a {
      min-height: 54px;
      font-size: 0.78rem;
    }
    .search-row {
      grid-template-columns: minmax(0, 1fr) auto;
    }
    .search-field {
      grid-column: 1/-1;
    }
    .content-page :global(.type-filter) {
      grid-column: 1;
    }
    .search-submit {
      padding-inline: 24px;
    }
    .filter-grid {
      grid-template-columns: 1fr;
      gap: 12px;
    }
    .results-heading {
      margin-inline: 16px;
    }
    .content-row {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
      padding: 20px 16px;
    }
    .item-status {
      grid-column: 1;
      grid-row: auto;
    }
    .item-actions {
      grid-column: 1;
      grid-row: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .edit-link {
      min-width: 118px;
    }
    .secondary-actions {
      gap: 18px;
    }
    .item-excerpt {
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
    .item-meta {
      font-size: 0.67rem !important;
    }
    .content-row h3 {
      font-size: 1rem !important;
    }
    .empty-state {
      padding: 44px 18px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .content-row {
      transition: none;
    }
  }
</style>
