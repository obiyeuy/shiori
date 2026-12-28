<script lang="ts">
  import type { ContentHealth, HealthIssueKind } from '$lib/server/operations/content-health';
  import { formatDate } from '$lib/presentation/format';
  let { health }: { health: ContentHealth } = $props();
  const checks: { key: HealthIssueKind; label: string }[] = [
    { key: 'drafts', label: '草稿' },
    { key: 'scheduled', label: '未来排期' },
    { key: 'missingSummary', label: '文章缺摘要' },
    { key: 'missingTags', label: '文章缺标签' },
    { key: 'missingCover', label: '文章缺封面' },
    { key: 'largeImages', label: '超大图片' },
    { key: 'brokenImages', label: '本地图片断链' }
  ];
</script>

<section class="content-health" aria-labelledby="content-health-title">
  <header>
    <h2 id="content-health-title">内容健康体检</h2>
    <p>检查了 {health.scanned} 份内容 · {formatDate(health.checkedAt)}</p>
  </header>
  <p class="health-note">
    草稿与未来排期覆盖全部内容，摘要、标签与封面检查仅针对文章。图片达到 24 MiB 提醒，超过 25 MiB
    无法公开读取。仅作只读检查，列表最多展示每项前 10 条。
  </p>
  {#if !health.available}<p role="alert">体检未完成，以下结果仅供核对已检查部分。</p>{/if}
  <div class="health-checks">
    {#each checks as check (check.key)}
      <details>
        <summary><span>{check.label}</span><strong>{health.counts[check.key]}</strong></summary>
        {#if health.issues[check.key].length}<ul>
            {#each health.issues[check.key] as issue}<li>
                <span>{issue.path}</span><small>{issue.detail}</small>
              </li>{/each}
          </ul>
        {:else}<p class="health-note">{health.available ? '未发现此项问题。' : '暂无已检查记录。'}</p>{/if}
      </details>
    {/each}
  </div>
  {#if health.warnings.length}<div class="health-warnings" role="status">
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
  .health-note {
    color: var(--muted);
    font-size: 0.8rem;
    line-height: 1.65;
  }
  .health-checks {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 16px;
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
  }
  @media (max-width: 760px) {
    .health-checks {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
