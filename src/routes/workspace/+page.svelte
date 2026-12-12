<script lang="ts">
  import { enhance } from '$app/forms';
  import { serviceStatus } from '$lib/workspace/service-status';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import { formatDateTime, formatDate } from '$lib/presentation/format';
  import { publicLabels, publicPaths, type PublicType } from '$lib/content/public';

  let { data, form } = $props();
  let reloading = $state(false);
  const contentTypes: PublicType[] = ['article', 'note', 'moment', 'project', 'tool', 'resource'];
  const typeRows = $derived(
    contentTypes.map((type) => ({ type, label: publicLabels[type], ...data.counts.byType[type] }))
  );
  const operationalRows = $derived([
    { label: '内容同步', status: data.contentSync },
    { label: '服务器备份', status: data.backups },
    { label: 'Mac 异地副本', status: data.remote },
    { label: '评论导出', status: data.comments },
    { label: '存储容量', status: data.storage }
  ]);
  const operationLabels: Record<string, string> = {
    unconfigured: '未配置',
    'no-record': '尚无记录',
    running: '进行中',
    success: '最近一次成功',
    failure: '最近一次失败',
    stale: '记录陈旧',
    'read-failure': '读取失败',
    unknown: '结果待确认'
  };
  const operationTone = (state: string) => {
    if (state === 'success') return 'is-success';
    if (state === 'failure' || state === 'read-failure') return 'is-error';
    if (state === 'stale' || state === 'running') return 'is-warning';
    return '';
  };
  const date = (value: Date | string | null) => formatDateTime(value, { year: undefined }, '暂无记录');
  // Warnings carry server paths; never echo absolute host/container paths in the UI.
  const shortPath = (path: string) => {
    const match = path.match(/(?:^|\/)((?:articles|notes|moments|projects|tools|resources|clippings)\/.*)$/);
    return match ? match[1] : path.split('/').filter(Boolean).pop() || '内容根目录';
  };
</script>

<svelte:head><title>概览 · 站长工作台</title></svelte:head>

<main class="dashboard workspace-page">
  <PageHeading
    title="站点概览"
    eyebrow="WORKSPACE / OVERVIEW"
    description="内容以 Markdown 存放在本地 Git 内容库，推送到服务器后校验并原子上线。"
  >
    {#snippet actions()}
      <form
        method="post"
        action="?/reload"
        use:enhance={() => {
          reloading = true;
          return async ({ update }) => {
            try {
              await update();
            } finally {
              reloading = false;
            }
          };
        }}
      >
        <button class="outline-action reload-action" type="submit" disabled={reloading} aria-busy={reloading}>
          {reloading ? '正在扫描…' : '刷新内容索引'}
        </button>
      </form>
      <a class="outline-action" href="/workspace/appearance">切换主题</a>
      <a class="outline-action" href="/" target="_blank" rel="noopener noreferrer">
        查看公开站 <span aria-hidden="true">↗</span>
      </a>
    {/snippet}
  </PageHeading>

  <Notice success={form?.success} />

  <section class="stats" aria-label="内容概览">
    <a class="ws-card stat-card success" href="/updates" target="_blank" rel="noopener noreferrer">
      <span class="stat-label"><i aria-hidden="true"></i>已公开内容</span>
      <strong>{data.counts.published}</strong>
      <small>查看全部记录 <span aria-hidden="true">↗</span></small>
    </a>
    <div class="ws-card stat-card warning">
      <span class="stat-label"><i aria-hidden="true"></i>本地草稿</span>
      <strong>{data.counts.drafts}</strong>
      <small>标记为草稿，暂不公开</small>
    </div>
    <a class="ws-card stat-card accent" href="/clippings">
      <span class="stat-label"><i aria-hidden="true"></i>私密收藏</span>
      <strong>{data.counts.clippings}</strong>
      <small>打开收藏 <span aria-hidden="true">→</span></small>
    </a>
    <div class="ws-card stat-card">
      <span class="stat-label"><i aria-hidden="true"></i>内容总计</span>
      <strong>{data.counts.total}</strong>
      <small>公开与草稿合计</small>
    </div>
  </section>

  <section class="overview-grid">
    <div class="overview-column">
      <div class="ws-card library-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">LIBRARY</p>
            <h2>内容库分布</h2>
          </div>
          <span class="summary-sub">来源：Git 内容库（personal-site-content）</span>
        </div>
        <div class="type-list">
          {#each typeRows as row (row.type)}
            <a class="type-row" href={`/${publicPaths[row.type]}`} target="_blank" rel="noopener noreferrer">
              <span class="type-main">
                <strong>{row.label}</strong>
                <small>{publicPaths[row.type]}/</small>
              </span>
              <span class="type-counts">
                <span class="ws-badge is-success">公开 {row.published}</span>
                {#if row.drafts}<span class="ws-badge is-warning">草稿 {row.drafts}</span>{/if}
              </span>
              <span class="draft-arrow" aria-hidden="true">↗</span>
            </a>
          {/each}
        </div>
        <p class="loaded-at">索引加载于 {date(data.contentLoadedAt)}</p>
      </div>

      {#if data.contentWarnings.length}
        <details class="ws-card warning-panel">
          <summary>
            <div>
              <p class="eyebrow">ATTENTION</p>
              <strong>内容告警 · {data.contentWarnings.length}</strong>
            </div>
            <span class="summary-sub">展开查看文件与原因</span>
          </summary>
          <ul class="warning-list">
            {#each data.contentWarnings as warning, index (index)}
              <li>
                <code title={warning.path}>{shortPath(warning.path)}</code>
                <span>{warning.message}</span>
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    </div>

    <div class="overview-column">
      <div class="ws-card services-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">SHORTCUTS</p>
            <h2>服务入口</h2>
          </div>
          <a class="more-link" href="/workspace/services">管理服务 <span aria-hidden="true">→</span></a>
        </div>
        {#if data.services.length}
          <div class="service-list">
            {#each data.services as service}
              <a class="service-tile" href={service.url} target="_blank" rel="noopener noreferrer">
                <span>
                  <strong>{service.name}</strong>
                  <small>{serviceStatus(service.status).label} · 更新于 {formatDate(service.status_updated_at)}</small>
                </span>
                <span class="draft-arrow" aria-hidden="true">↗</span>
              </a>
            {/each}
          </div>
        {:else}
          <div class="empty-service">
            <p>还没有常用服务入口。</p>
            <a class="text-action" href="/workspace/services">添加第一个服务 →</a>
          </div>
        {/if}
      </div>

      <details class="ws-card status-section" open>
        <summary>
          <div>
            <p class="eyebrow">SYSTEM</p>
            <strong>运行状态</strong>
          </div>
          <span class="summary-sub">同步、备份与存储</span>
        </summary>
        <div class="operations">
          {#each operationalRows as { label, status }}
            <div class="op-row" title={status.detail ?? undefined}>
              <span class="op-main">
                <strong>{label}</strong>
                {#if status.eventAt}<small>{date(status.eventAt)}</small>{/if}
              </span>
              <span class={`ws-badge ${operationTone(status.state)}`}>{operationLabels[status.state]}</span>
            </div>
          {/each}
        </div>
        <a class="more-link ops-link" href="/workspace/operations">查看完整运行记录 →</a>
      </details>
    </div>
  </section>
</main>

<style>
  .dashboard {
    max-width: 1080px !important;
    min-width: 0;
    display: grid;
    gap: 14px;
  }

  .eyebrow {
    margin: 0 0 3px;
    color: var(--primary);
    font: 700 10px/1.3 var(--font-mono);
    letter-spacing: 0.13em;
  }

  .outline-action {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 5px 12px;
    border: 1px solid var(--glass-border);
    border-radius: 9px;
    background: var(--glass-bg-strong);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    box-shadow: 0 2px 8px -4px rgba(24, 22, 42, 0.08);
    backdrop-filter: blur(12px);
  }

  button.outline-action {
    font-family: inherit;
    cursor: pointer;
  }

  button.outline-action:disabled {
    cursor: progress;
    opacity: 0.7;
  }

  .outline-action:hover,
  .outline-action:focus-visible {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--surface-raised);
  }

  .reload-action {
    border-color: color-mix(in srgb, var(--primary) 35%, var(--glass-border));
    background: color-mix(in srgb, var(--primary) 10%, var(--glass-bg-strong));
    color: var(--focus);
  }

  .reload-action:hover:not(:disabled),
  .reload-action:focus-visible {
    background: var(--primary);
    color: var(--on-primary);
    border-color: var(--primary);
  }

  .more-link,
  .text-action {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    color: var(--focus);
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
  }

  .more-link:hover,
  .text-action:hover {
    color: var(--primary);
  }

  /* 4 Bento Stat Cards */
  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }

  .stat-card {
    display: grid;
    gap: 5px;
    padding: 14px 16px;
    color: var(--text);
    text-decoration: none;
    transition:
      transform 0.16s ease,
      border-color 0.16s ease,
      box-shadow 0.16s ease;
  }

  a.stat-card:hover {
    transform: translateY(-1px);
    border-color: color-mix(in srgb, var(--primary) 40%, var(--glass-border));
    box-shadow: var(--shadow-sm);
  }

  .stat-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12.5px;
  }

  .stat-label i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--border);
  }

  .stat-card.accent .stat-label i {
    background: var(--primary);
  }

  .stat-card.success .stat-label i {
    background: var(--success);
  }

  .stat-card.warning .stat-label i {
    background: var(--warning);
  }

  .stat-card strong {
    font: 600 24px/1.15 var(--font-accent);
    letter-spacing: -0.02em;
  }

  .stat-card.accent strong {
    color: var(--focus);
  }

  .stat-card.success strong {
    color: var(--success);
  }

  .stat-card.warning strong {
    color: var(--warning);
  }

  .stat-card small {
    color: var(--muted);
    font-size: 11.5px;
  }

  /* Two-Column Bento Content */
  .overview-grid {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 14px;
    align-items: start;
  }

  .overview-column {
    display: grid;
    gap: 14px;
    min-width: 0;
  }

  .section-heading {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
  }

  .section-heading h2 {
    margin: 0;
  }

  .type-list {
    display: grid;
    gap: 6px;
  }

  .type-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 11px;
    border: 1px solid var(--glass-line);
    border-radius: 11px;
    background: var(--glass-bg-subtle);
    color: var(--text);
    text-decoration: none;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease,
      transform 0.15s ease;
  }

  .type-row:hover {
    background: var(--surface-raised);
    border-color: color-mix(in srgb, var(--primary) 35%, var(--glass-line));
    color: var(--focus);
    transform: translateX(2px);
  }

  .type-main {
    display: grid;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .type-main strong {
    font-size: 13.5px;
    line-height: 1.4;
  }

  .type-main small {
    color: var(--muted);
    font: 500 11px/1.3 var(--font-mono);
  }

  .type-counts {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
  }

  .draft-arrow {
    color: var(--muted);
    font-size: 0.9rem;
    flex-shrink: 0;
  }

  .loaded-at {
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 11.5px;
  }

  .warning-panel summary {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    list-style: none;
  }

  .warning-panel summary::-webkit-details-marker {
    display: none;
  }

  .warning-panel summary strong {
    color: var(--warning);
    font-size: 1.02rem;
  }

  .warning-list {
    display: grid;
    gap: 8px;
    max-height: 320px;
    margin: 14px 0 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  .warning-list li {
    display: grid;
    gap: 3px;
    padding: 9px 12px;
    border-left: 3px solid var(--warning);
    border-radius: 9px;
    background: var(--glass-bg-subtle);
    font-size: 0.82rem;
    overflow-wrap: anywhere;
  }

  .warning-list code {
    color: var(--muted);
    font: 500 11.5px/1.4 var(--font-mono);
  }

  /* Services & Operations */
  .service-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .service-tile {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 13px 15px;
    border: 1px solid var(--glass-line);
    border-radius: 14px;
    background: var(--glass-bg-subtle);
    color: var(--text);
    text-decoration: none;
  }

  .service-tile:hover {
    background: var(--surface-raised);
    border-color: color-mix(in srgb, var(--primary) 35%, var(--glass-line));
    color: var(--focus);
  }

  .service-tile > span:first-child {
    display: grid;
    gap: 3px;
    min-width: 0;
  }

  .service-tile strong {
    font-size: 0.92rem;
  }

  .service-tile small {
    color: var(--muted);
    font-size: 0.74rem;
  }

  .empty-service {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 18px;
    border: 1px dashed var(--border);
    border-radius: 14px;
    background: var(--glass-bg-subtle);
    color: var(--muted);
  }

  .empty-service p {
    margin: 0;
  }

  .status-section summary {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    list-style: none;
  }

  .status-section summary::-webkit-details-marker {
    display: none;
  }

  .status-section summary strong {
    font-size: 1.08rem;
  }

  .summary-sub {
    color: var(--muted);
    font-size: 0.78rem;
  }

  .operations {
    display: grid;
    gap: 8px;
    margin: 14px 0 12px;
  }

  .op-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 11px;
    background: var(--glass-bg-subtle);
  }

  .op-main {
    display: grid;
    gap: 1px;
    min-width: 0;
  }

  .op-row strong {
    font-weight: 500;
    font-size: 0.86rem;
  }

  .op-main small {
    color: var(--muted);
    font-size: 0.72rem;
  }

  .ops-link {
    margin-top: 4px;
  }

  @media (max-width: 900px) {
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .overview-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .service-list {
      grid-template-columns: 1fr;
    }
    .empty-service {
      flex-direction: column;
      align-items: flex-start;
    }
  }
</style>
