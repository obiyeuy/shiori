<script lang="ts">
  import type { ContentHealth, HealthIssueKind } from '$lib/server/operations/content-health';
  import { formatDate } from '$lib/presentation/format';
  let { health }: { health: ContentHealth } = $props();
  type Group = 'all' | 'media' | 'links' | 'metadata' | 'publishing';
  let selected = $state<Group>('all');
  let onlyIssues = $state(false);
  const groups: { key: Group; label: string }[] = [
    { key: 'all', label: '全部' },
    { key: 'media', label: '媒体资源' },
    { key: 'links', label: '站内链接' },
    { key: 'metadata', label: '文头规范' },
    { key: 'publishing', label: '发布状态' }
  ];
  const checks: { key: HealthIssueKind; group: Group; label: string; guide: string }[] = [
    {
      key: 'brokenImages',
      group: 'media',
      label: '本地图片断链',
      guide: '核对图片或封面引用的大小写与相对路径，并在对应内容目录恢复文件。'
    },
    {
      key: 'largeImages',
      group: 'media',
      label: '待优化位图',
      guide: '按建议宽度离线导出 WebP / AVIF，检查画质后手动替换并同步内容。'
    },
    {
      key: 'invalidImages',
      group: 'media',
      label: '位图格式异常',
      guide: '检查原文件是否截断、扩展名是否与实际位图一致；重新导出受支持的格式。'
    },
    {
      key: 'orphanAssets',
      group: 'media',
      label: '疑似孤儿资源',
      guide: '清单只表示内容树内未引用。先核对外部链接、历史文章与恢复途径，再决定是否手动清理。'
    },
    {
      key: 'brokenLinks',
      group: 'links',
      label: '站内链接断链',
      guide: '修正目标 slug 或相对路径；标题锚点使用页面目录给出的 #heading-N，并确认目标已公开。'
    },
    { key: 'missingSummary', group: 'metadata', label: '文章缺摘要', guide: '在文章文头填写 summary，概括内容重点。' },
    { key: 'missingTags', group: 'metadata', label: '文章缺标签', guide: '在文章文头填写 tags，便于分类和检索。' },
    {
      key: 'missingCover',
      group: 'metadata',
      label: '文章缺封面',
      guide: '填写 cover 相对路径，或在内容包内放置约定的 cover 图片。'
    },
    {
      key: 'missingDraft',
      group: 'metadata',
      label: '未显式标记 draft',
      guide: '确认发布意图后写入 draft: true 或 draft: false；缺省值为 false。'
    },
    { key: 'drafts', group: 'publishing', label: '草稿', guide: '草稿不会公开。准备完成后手动将 draft 改为 false。' },
    {
      key: 'scheduled',
      group: 'publishing',
      label: '未来排期',
      guide: '核对发布日期与时区；未来内容暂不进入公开页面。'
    }
  ];
  const visible = $derived(
    checks.filter(
      (check) => (selected === 'all' || check.group === selected) && (!onlyIssues || health.counts[check.key] > 0)
    )
  );
  const total = $derived(checks.reduce((sum, check) => sum + health.counts[check.key], 0));
  const groupCount = (group: Group) =>
    checks
      .filter((check) => group === 'all' || check.group === group)
      .reduce((sum, check) => sum + health.counts[check.key], 0);
</script>

<section class="content-health" aria-labelledby="content-health-title">
  <header>
    <h2 id="content-health-title">内容健康体检</h2>
    <p>检查了 {health.scanned} 份内容 · {health.scannedAssets} 个位图 · {formatDate(health.checkedAt)}</p>
  </header>
  <p class="health-note">
    只读诊断，不会修改或删除文件。位图达到 2 MiB 或 400 万总像素提醒；草稿与未来排期分别计数。每类显示前 10
    条明细，计数覆盖全部已检查记录。
  </p>
  {#if !health.available}<p class="incomplete" role="alert">体检未完成，以下结果仅供核对已检查部分。</p>{/if}
  <dl class="health-overview" aria-label="体检统计">
    <div>
      <dt>全部提示</dt>
      <dd>{total}</dd>
    </div>
    <div>
      <dt>媒体资源</dt>
      <dd>{groupCount('media')}</dd>
    </div>
    <div>
      <dt>站内链接</dt>
      <dd>{groupCount('links')}</dd>
    </div>
    <div>
      <dt>文头规范</dt>
      <dd>{groupCount('metadata')}</dd>
    </div>
  </dl>
  <div class="health-filters" role="group" aria-label="按问题类别筛选">
    {#each groups as group (group.key)}
      <button type="button" aria-pressed={selected === group.key} onclick={() => (selected = group.key)}
        >{group.label}<span>{groupCount(group.key)}</span></button
      >
    {/each}
  </div>
  <label class="issue-toggle"><input type="checkbox" bind:checked={onlyIssues} />只显示有提示的类别</label>
  <p class="filter-status" role="status">当前显示 {visible.length} 个类别</p>
  <div class="health-checks">
    {#each visible as check (check.key)}
      <details>
        <summary><span>{check.label}</span><strong>{health.counts[check.key]}</strong></summary>
        <p class="health-note">{check.guide}</p>
        {#if health.issues[check.key].length}
          <ul>
            {#each health.issues[check.key] as issue}<li>
                <span>{issue.path}</span><small>{issue.detail}</small
                >{#if issue.bytes !== undefined && check.key !== 'largeImages'}<small>{issue.bytes} 字节</small>{/if}
              </li>{/each}
          </ul>
          {#if health.counts[check.key] > health.issues[check.key].length}<p class="health-note">
              还有 {health.counts[check.key] - health.issues[check.key].length} 条未展开，请修复当前清单后重新体检。
            </p>{/if}
        {:else}<p class="health-note">{health.available ? '未发现此项问题。' : '暂无已检查记录。'}</p>{/if}
      </details>
    {:else}<p class="health-note">此筛选下暂无提示。</p>{/each}
  </div>
  {#if health.warnings.length}<div class="health-warnings">
      <p>部分内容需人工核对：</p>
      <ul>
        {#each health.warnings as warning}<li>{warning}</li>{/each}
      </ul>
    </div>{/if}
</section>

<style>
  .content-health {
    min-width: 0;
    margin-top: 28px;
    padding-top: 24px;
    border-top: 1px solid var(--line);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px 20px;
  }
  h2 {
    margin: 0;
    font-size: 1.1rem;
  }
  header p,
  .health-note,
  .filter-status {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.65;
  }
  .health-overview {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
    margin: 20px 0;
  }
  .health-overview div {
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  dt {
    color: var(--muted);
    font-size: 0.8rem;
  }
  dd {
    margin: 8px 0 0;
    font-size: 1.4rem;
    color: var(--focus);
  }
  .health-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .health-filters button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--text);
    background: var(--surface);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .health-filters button[aria-pressed='true'] {
    color: var(--focus);
    border-color: var(--focus);
    background: var(--primary-soft);
  }
  .health-filters button:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 3px;
  }
  .health-filters span {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .issue-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    width: fit-content;
    margin-top: 8px;
    font-size: 0.85rem;
    cursor: pointer;
  }
  .filter-status {
    margin: 0 0 10px;
  }
  .health-checks {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  details {
    min-width: 0;
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: 44px;
    cursor: pointer;
    font-size: 0.85rem;
  }
  strong {
    color: var(--focus);
  }
  ul {
    margin: 8px 0;
    padding-left: 18px;
  }
  li {
    padding: 5px 0;
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
  small {
    display: block;
    color: var(--muted);
    line-height: 1.5;
  }
  .health-warnings {
    margin-top: 12px;
    font-size: 0.8rem;
    overflow-wrap: anywhere;
  }
  .incomplete {
    color: var(--error);
  }
  @media (max-width: 760px) {
    .health-checks {
      grid-template-columns: minmax(0, 1fr);
    }
    .health-overview {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
