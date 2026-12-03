<script lang="ts">
  import { serviceStatus } from '$lib/workspace/service-status';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import { formatDateTime, formatDate } from '$lib/presentation/format';
  import Select from '$lib/components/ui/Select.svelte';
  import { publicLabels } from '$lib/content/public';

  let { data } = $props();
  const operationalRows = $derived([
    { label: '排期扫描', status: data.scanner },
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
  const statusLabels = { pending: '待执行', running: '执行中', retrying: '等待重试', failed: '需要处理' } as Record<
    string,
    string
  >;
  const date = (value: Date | string | null) => formatDateTime(value, { year: undefined }, '暂无记录');
</script>

<svelte:head><title>概览 · 站长工作台</title></svelte:head>

<main class="dashboard workspace-page">
  <PageHeading title="写作概览" eyebrow="WRITING DESK / OVERVIEW" description="接着写下去，也看看即将发布的内容。">
    {#snippet actions()}
      <a class="outline-action" href="/workspace/appearance">切换主题</a>
      <a class="outline-action" href="/" target="_blank" rel="noopener noreferrer">
        查看公开站 <span aria-hidden="true">↗</span>
      </a>
    {/snippet}
  </PageHeading>

  <section class="ws-card writing-hero" aria-labelledby="quick-create-title">
    <div class="hero-copy">
      <p class="eyebrow">QUICK START</p>
      <h2 id="quick-create-title">开启新草稿</h2>
      <p>写一篇新文章、记一段笔记，或发布一条近况动态。</p>
    </div>
    <form class="create-form" method="post" action="/workspace/content?/create">
      <label class="sr-only" for="create-type">内容类型</label>
      <div class="create-controls">
        <Select id="create-type" name="type">
          {#each Object.entries(publicLabels).filter( ([value]) => ['article', 'note', 'moment', 'project'].includes(value) ) as [value, label]}
            <option {value}>{label}</option>
          {/each}
        </Select>
        <button class="primary" type="submit">开始写作 <span aria-hidden="true">→</span></button>
      </div>
    </form>
  </section>

  <section class="stats" aria-label="内容概览">
    <a class="ws-card stat-card accent" href="/workspace/content?published=no">
      <span class="stat-label"><i aria-hidden="true"></i>未公开内容</span>
      <strong>{data.counts.drafts}</strong>
      <small>继续编辑 <span aria-hidden="true">→</span></small>
    </a>
    <a class="ws-card stat-card" href="/workspace/content">
      <span class="stat-label"><i aria-hidden="true"></i>未归档内容</span>
      <strong>{data.counts.total}</strong>
      <small>查看全部 <span aria-hidden="true">→</span></small>
    </a>
    <a class="ws-card stat-card success" href="/workspace/content?published=yes">
      <span class="stat-label"><i aria-hidden="true"></i>已公开</span>
      <strong>{data.counts.published}</strong>
      <small>浏览公开内容 <span aria-hidden="true">→</span></small>
    </a>
    <a class="ws-card stat-card warning" href="/workspace/schedules">
      <span class="stat-label"><i aria-hidden="true"></i>待处理排期</span>
      <strong>{data.counts.overdue}</strong>
      <small>查看排期 <span aria-hidden="true">→</span></small>
    </a>
  </section>

  <section class="writing-grid">
    <div class="ws-card draft-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">IN PROGRESS</p>
          <h2>最近草稿</h2>
        </div>
        <a class="more-link" href="/workspace/content">全部内容 <span aria-hidden="true">→</span></a>
      </div>
      {#if data.drafts.length}
        <div class="draft-list editorial-list">
          {#each data.drafts as draft, index}
            <a class="draft-row" href={`/workspace/content/${draft.id}/edit`}>
              <span class="draft-index">{String(index + 1).padStart(2, '0')}</span>
              <span class="draft-main">
                <strong>{draft.title}</strong>
                <small>最后编辑 · {date(draft.updated_at)}</small>
              </span>
              <span class="draft-arrow" aria-hidden="true">↗</span>
            </a>
          {/each}
        </div>
      {:else}
        <div class="empty-state">
          <strong>还没有草稿</strong>
          <p>写下第一段内容，让这个工作台开始运转。</p>
          <a class="text-action" href="/workspace/content">创建第一篇 →</a>
        </div>
      {/if}
    </div>

    <div class="ws-card schedule-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">NEXT UP</p>
          <h2>发布队列</h2>
        </div>
        <a class="more-link" href="/workspace/schedules">管理排期 <span aria-hidden="true">→</span></a>
      </div>
      {#if data.upcoming.length}
        <div class="schedule-list publish-queue">
          {#each data.upcoming as schedule}
            <a class="schedule-row" href={`/workspace/schedules/${schedule.id}`}>
              <span class="schedule-date">
                <strong>{formatDate(schedule.run_at, { month: 'numeric', day: 'numeric' })}</strong>
                <small>{formatDate(schedule.run_at, { hour: '2-digit', minute: '2-digit' })}</small>
              </span>
              <span class="schedule-main">
                <strong>{statusLabels[schedule.status] ?? schedule.status}</strong>
                <small>打开排期详情</small>
              </span>
              <span class="draft-arrow" aria-hidden="true">→</span>
            </a>
          {/each}
        </div>
      {:else}
        <div class="empty-state">
          <strong>近期没有排期</strong>
          <p>准备好后，可以为内容设置定时发布。</p>
          <a class="text-action" href="/workspace/content">选择内容 →</a>
        </div>
      {/if}
    </div>
  </section>

  <section class="bottom-grid">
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
        <span class="summary-sub">备份、排期与存储</span>
      </summary>
      <div class="operations">
        {#each operationalRows as { label, status }}
          <div class="op-row">
            <strong>{label}</strong>
            <span class={`ws-badge ${operationTone(status.state)}`}>{operationLabels[status.state]}</span>
          </div>
        {/each}
      </div>
      <a class="more-link ops-link" href="/workspace/operations">查看完整运行记录 →</a>
    </details>
  </section>
</main>

<style>
  .dashboard {
    max-width: 1080px !important;
    min-width: 0;
    display: grid;
    gap: 14px;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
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

  .outline-action:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--surface-raised);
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

  /* Quick-Create Hero */
  .writing-hero {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 14px 22px;
    padding: 14px 18px;
    background:
      linear-gradient(135deg, color-mix(in srgb, var(--primary) 9%, var(--glass-bg-strong)), var(--glass-bg));
  }

  .hero-copy h2 {
    margin: 0;
  }

  .hero-copy p:not(.eyebrow) {
    margin: 3px 0 0;
    color: var(--muted);
    font-size: 12.5px;
  }

  .create-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .create-controls :global(.ui-select) {
    width: 118px;
  }

  .create-controls button {
    padding-inline: 14px;
    white-space: nowrap;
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

  .stat-card:hover {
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
  .writing-grid {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 14px;
    align-items: start;
  }

  .bottom-grid {
    display: grid;
    grid-template-columns: 1.45fr 1fr;
    gap: 14px;
    align-items: start;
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

  .draft-list,
  .schedule-list {
    display: grid;
    gap: 6px;
  }

  .draft-row,
  .schedule-row {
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

  .draft-row:hover,
  .schedule-row:hover {
    background: var(--surface-raised);
    border-color: color-mix(in srgb, var(--primary) 35%, var(--glass-line));
    color: var(--focus);
    transform: translateX(2px);
  }

  .draft-index {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 7px;
    background: var(--primary-soft);
    color: var(--focus);
    font: 600 11px/1 var(--font-mono);
    flex-shrink: 0;
  }

  .draft-main,
  .schedule-main {
    display: grid;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .draft-main strong,
  .schedule-main strong {
    font-size: 13.5px;
    line-height: 1.4;
    overflow-wrap: anywhere;
  }

  .draft-main small,
  .schedule-main small {
    color: var(--muted);
    font-size: 11.5px;
  }

  .draft-arrow {
    color: var(--muted);
    font-size: 0.9rem;
    flex-shrink: 0;
  }

  .schedule-date {
    display: grid;
    place-items: center;
    min-width: 58px;
    padding: 6px 8px;
    border-radius: 11px;
    background: var(--soft);
    text-align: center;
    flex-shrink: 0;
  }

  .schedule-date strong {
    font: 600 0.86rem/1.2 var(--font-mono);
    color: var(--focus);
  }

  .schedule-date small {
    font: 500 0.68rem/1.2 var(--font-mono);
    color: var(--muted);
  }

  .empty-state {
    display: grid;
    place-items: center;
    gap: 6px;
    min-height: 150px;
    padding: 24px 16px;
    border: 1px dashed var(--border);
    border-radius: 14px;
    background: var(--glass-bg-subtle);
    text-align: center;
    color: var(--muted);
  }

  .empty-state strong {
    color: var(--text);
    font-size: 0.94rem;
  }

  .empty-state p {
    margin: 0;
    font-size: 0.84rem;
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

  .op-row strong {
    font-weight: 500;
    font-size: 0.86rem;
  }

  .ops-link {
    margin-top: 4px;
  }

  @media (max-width: 900px) {
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .writing-grid,
    .bottom-grid {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 640px) {
    .writing-hero {
      grid-template-columns: 1fr;
    }
    .create-controls {
      width: 100%;
    }
    .create-controls :global(.ui-select) {
      flex: 1;
      width: auto;
    }
    .service-list {
      grid-template-columns: 1fr;
    }
    .empty-service {
      flex-direction: column;
      align-items: flex-start;
    }
  }
</style>
