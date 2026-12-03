<script lang="ts">
  import { formatDateTime } from '$lib/presentation/format';
  import Pagination from '$lib/components/ui/Pagination.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  let { data } = $props();
</script>

<svelte:head><title>排期 · 站长工作台</title></svelte:head>

<main class="schedule-page workspace-page">
  <PageHeading
    title="排期"
    eyebrow="PUBLISH QUEUE"
    description="排期发布冻结版本；修改草稿不会自动替换待发版本。失败项目优先显示。"
    count={data.total}
  />
  <ul class="schedule-list">
    {#each data.items as item}
      <li class:failed={!!item.last_error}>
        <a href={`/workspace/schedules/${item.id}`}>查看排期</a>
        <p>{item.status} · {formatDateTime(String(item.run_at), { second: '2-digit' })} · 尝试 {item.attempts} 次</p>
        {#if item.last_error}<p role="alert">{item.last_error}</p>{/if}
      </li>
    {/each}
  </ul>
  {#if !data.items.length}<p class="empty">尚无排期，请从内容的发布设置创建。</p>{/if}
  <Pagination
    label="排期分页"
    previous={data.page > 1 ? `?page=${data.page - 1}` : null}
    next={data.page * 20 < data.total ? `?page=${data.page + 1}` : null}
  />
</main>

<style>
  .schedule-page {
    max-width: 1080px !important;
  }

  .schedule-list {
    display: grid;
    gap: 8px;
    padding: 0;
    margin: 0;
    list-style: none;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 16px;
    padding: 12px 16px;
    border: 1px solid var(--glass-border);
    border-radius: 13px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
    overflow-wrap: anywhere;
  }
  .schedule-list li.failed {
    border-left: 3px solid var(--error);
    background: color-mix(in srgb, var(--error) 8%, var(--glass-bg));
  }
  .schedule-list a {
    display: inline-flex;
    align-items: center;
    min-height: 30px;
    font-weight: 700;
    text-decoration: none;
  }
  .empty {
    padding: 28px 18px;
    margin: 0;
    border: 1px dashed var(--border);
    border-radius: 14px;
    background: var(--glass-bg-subtle);
    color: var(--muted);
    text-align: center;
    line-height: 1.65;
  }
</style>
