<script lang="ts">
  import PageHeading from './PageHeading.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import SeriesForm from './SeriesForm.svelte';
  type Group = {
    id: string;
    name: string;
    description: string;
    cover: string | null;
    status: string;
    archived: boolean;
    members: string[];
    sort_order: string;
  };
  let {
    data,
    form
  }: {
    data: {
      groups: Group[];
      content: { id: string; title: string }[];
      editing: string | null;
      kind: 'series' | 'collection';
    };
    form?: { error?: string; input?: Record<string, unknown> } | null;
  } = $props();
  let query = $state('');
  const label = $derived(data.kind === 'series' ? '系列' : '合集');
  const base = $derived(data.kind === 'series' ? '/workspace/series' : '/workspace/collections');
  const selected = $derived(data.groups.find((g) => g.id === data.editing));
  const value = $derived(
    form?.input ??
      (selected
        ? { ...selected, sortOrder: selected.sort_order }
        : {
            name: '',
            description: '',
            status: 'draft',
            archived: false,
            members: [],
            sortOrder: data.kind === 'series' ? 'manual' : 'newest'
          })
  );
  const filtered = $derived(
    data.groups.filter((g) => `${g.name} ${g.description}`.toLowerCase().includes(query.toLowerCase()))
  );
</script>

<svelte:head><title>{label} · 站长工作台</title></svelte:head>
<main class="group-page" class:editing={!!data.editing} class:workspace-page={!data.editing}>
  {#if data.editing}
    <a class="back" href={base}>← 全部{label}</a>
    <PageHeading
      title={selected ? `编辑${label}` : `新建${label}`}
      eyebrow={data.kind === 'series' ? 'SERIES' : 'COLLECTIONS'}
    />
    <Notice error={form?.error} />
    <div class="editor-surface">
      {#key JSON.stringify(value)}<SeriesForm value={value as never} content={data.content} kind={data.kind} />{/key}
    </div>
  {:else}
    <PageHeading
      title={label}
      count={data.groups.length}
      eyebrow={data.kind === 'series' ? 'SERIES' : 'COLLECTIONS'}
      description={data.kind === 'series'
        ? '安排章节先后，让读者沿着清晰的顺序继续阅读。'
        : '按主题自由收录文章与笔记，不必按顺序阅读。'}
      >{#snippet actions()}<a class="primary" href={`${base}?edit=new`}>＋ 新建{label}</a>{/snippet}</PageHeading
    >
    {#if data.groups.length}<label class="search"
        >查找{label}<input type="search" bind:value={query} placeholder={`搜索${label}名称或简介…`} /></label
      >{/if}
    <div class="group-list">
      {#each filtered as group}
        <a class="group-row" href={`${base}?edit=${group.id}`}>
          <div class="row-meta">
            <span class="kind">{data.kind === 'series' ? '顺序阅读' : '自由阅读'}</span><span class="status"
              >{group.status === 'public' ? '公开' : '草稿'}{group.archived ? ' · 已归档' : ''}</span
            >
          </div>
          <h2>{group.name}</h2>
          <p class="description">{group.description || '还没有简介，点击添加。'}</p>
          <div class="row-actions">
            <span>{group.members.length} {data.kind === 'series' ? '篇章节' : '篇内容'}</span><span>编辑{label} →</span>
          </div>
        </a>
      {/each}
    </div>
    {#if !filtered.length}<div class="empty">
        <h2>{query ? '没有匹配的结果' : `还没有${label}`}</h2>
        <p class="muted">
          {query
            ? '试试其他关键词。'
            : data.kind === 'series'
              ? '从教程或连载开始，添加文章后安排章节顺序。'
              : '选定一个主题，再把相关的文章和笔记收录进来。'}
        </p>
      </div>{/if}
  {/if}
</main>

<style>
  .group-page {
    max-width: 1080px !important;
  }
  .group-page.editing {
    max-width: 920px !important;
  }
  .back {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    padding: 4px 11px;
    margin-bottom: 10px;
    border: 1px solid var(--glass-border);
    border-radius: 9px;
    background: var(--glass-bg);
    text-decoration: none;
    font-size: 12.5px;
  }
  .muted,
  .back,
  .status,
  .kind {
    color: var(--muted);
  }
  .primary {
    display: inline-flex;
    align-items: center;
    padding: 6px 14px;
    min-height: 34px;
    border-radius: 9px;
    background: var(--primary);
    color: var(--on-primary);
    font-size: 13px;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
  }
  .search {
    display: grid;
    gap: 5px;
    max-width: 340px;
    margin: 0 0 14px;
    color: var(--muted);
    font-size: 12px;
  }
  .search input {
    width: 100%;
    background: var(--glass-bg-strong);
  }
  .group-list {
    display: grid;
    gap: 10px;
  }
  .group-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 5px 18px;
    padding: 14px 18px;
    border: 1px solid var(--glass-border);
    border-radius: 14px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
    text-decoration: none;
    color: var(--text);
    transition: border-color 0.15s ease;
  }
  .group-row:hover {
    border-color: color-mix(in srgb, var(--primary) 38%, var(--glass-border));
  }
  .group-row:hover h2,
  .group-row:hover .row-actions {
    color: var(--focus);
  }
  .row-meta,
  .row-actions {
    display: flex;
    gap: 12px;
    font-size: 12px;
  }
  .row-meta {
    grid-column: 1/-1;
    justify-content: space-between;
  }
  .group-row h2 {
    margin: 2px 0;
    font-size: 15px !important;
  }
  .description {
    grid-column: 1;
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  .row-actions {
    grid-column: 2;
    grid-row: 2/4;
    align-self: center;
    align-items: flex-end;
    flex-direction: column;
    color: var(--primary);
    font-weight: 600;
  }
  .editor-surface {
    padding: 18px 20px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .empty {
    padding: 28px 18px;
    border: 1px dashed var(--border);
    border-radius: 14px;
    background: var(--glass-bg-subtle);
    text-align: center;
  }
  .empty h2 {
    margin: 0 0 6px;
  }
  .empty p {
    max-width: 520px;
    margin: 0 auto;
    line-height: 1.65;
  }
  .group-row:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 3px;
  }

  @media (max-width: 600px) {
    .search {
      max-width: none;
    }
    .group-row {
      grid-template-columns: 1fr;
      gap: 8px;
      padding: 14px;
    }
    .row-actions {
      grid-column: 1;
      grid-row: auto;
      align-items: center;
      flex-direction: row;
      justify-content: space-between;
      margin-top: 4px;
    }
  }
</style>
