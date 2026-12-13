<script lang="ts">
  import Status from '$lib/components/ui/Status.svelte';
  import { formatDateTime as date } from '$lib/presentation/format';
  import type { OperationalStatus } from '$lib/server/content/types';
  let {
    title,
    status,
    description = ''
  }: { title: string; status: OperationalStatus; description?: string } = $props();
  const labels = {
    unconfigured: '未配置',
    'no-record': '尚无记录',
    running: '进行中',
    success: '最近一次成功',
    failure: '最近一次失败',
    stale: '记录陈旧',
    'read-failure': '读取失败',
    unknown: '结果待确认'
  };
  const guidance = {
    unconfigured: '尚未配置状态采集，请先完成相应任务配置。',
    'no-record': '尚未收到采集记录，任务运行后可在这里查看。',
    running: '任务正在运行，请稍后查看采集结果。',
    success: '最近一次采集记录显示任务成功。',
    failure: '最近一次任务失败，请检查任务日志。',
    stale: '记录已超过有效期，请检查任务是否仍在按时运行。',
    'read-failure': '无法读取状态记录，请检查采集文件与读取权限。',
    unknown: '任务结果尚未确认，请核对实际运行情况。'
  };
</script>

<section class="operation" aria-label={title}>
  <div class="operation-heading">
    <h2>{title}</h2>
    <Status
      tone={status.state === 'success'
        ? 'success'
        : ['failure', 'read-failure'].includes(status.state)
          ? 'error'
          : ['running', 'stale', 'unknown'].includes(status.state)
            ? 'warning'
            : 'neutral'}>{labels[status.state]}</Status
    >
  </div>
  <p class="description">{description}</p>
  <div class="operation-body">
    <p class="operation-guidance">{guidance[status.state]}</p>
    <p class="collected">数据采集于 <span>{date(status.collectedAt)}</span></p>
    <details>
      <summary>查看记录详情</summary>
      <dl>
        <div>
          <dt>事件发生于</dt>
          <dd>{date(status.eventAt)}</dd>
        </div>
        <div>
          <dt>数据采集于</dt>
          <dd>{date(status.collectedAt)}</dd>
        </div>
        <div>
          <dt>最近成功</dt>
          <dd>{date(status.lastSuccessAt)}</dd>
        </div>
        <div>
          <dt>最近失败</dt>
          <dd>{date(status.lastFailureAt)}</dd>
        </div>
      </dl>
      {#if status.detail}<p class="record-detail">{status.detail}</p>{/if}
    </details>
  </div>
</section>

<style>
  .operation {
    display: grid;
    grid-template-columns: minmax(170px, 0.48fr) minmax(0, 1.52fr);
    gap: 8px 28px;
    padding: 16px 18px;
    margin-bottom: 12px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
    min-width: 0;
  }
  .operation-heading {
    grid-column: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
  }
  .operation-heading h2 {
    margin: 0;
  }
  .description {
    grid-column: 1;
    max-width: 28ch;
    margin: 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.55;
  }
  .operation-body {
    grid-column: 2;
    grid-row: 1 / span 2;
    min-width: 0;
  }
  .operation-guidance {
    margin: 0 0 6px;
    line-height: 1.6;
  }
  .collected {
    margin: 0;
    color: var(--muted);
    font-size: 12px;
  }
  .collected span {
    margin-left: 8px;
    font-family: var(--font-mono);
  }
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 32px !important;
    margin-top: 6px;
    color: var(--focus);
    cursor: pointer;
    list-style: none;
    font-size: 12.5px;
    font-weight: 600;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::after {
    content: '＋';
  }
  details[open] summary::after {
    content: '−';
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px 24px;
    margin: 12px 0 0;
  }
  dt,
  dd {
    margin: 0;
    font-size: 0.75rem;
    overflow-wrap: anywhere;
  }
  dt {
    margin-bottom: 4px;
    color: var(--muted);
  }
  .record-detail {
    margin: 16px 0 0;
    color: var(--muted);
    overflow-wrap: anywhere;
    line-height: 1.7;
  }
  @media (max-width: 800px) {
    .operation {
      grid-template-columns: 1fr;
      gap: 8px;
      padding: 24px 0;
    }
    .operation-heading {
      justify-content: space-between;
    }
    .description {
      max-width: 65ch;
    }
    .operation-body {
      grid-column: 1;
      grid-row: auto;
      margin-top: 8px;
    }
  }
  @media (max-width: 520px) {
    dl {
      grid-template-columns: 1fr;
    }
  }
</style>
