<script lang="ts">
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Operation from '$lib/components/workspace/Operation.svelte';
  import ContentHealth from '$lib/components/workspace/ContentHealth.svelte';
  let { data } = $props();
  const streams: Record<(typeof data.records)[number]['key'], { title: string; description: string }> = {
    'content-sync': {
      title: '内容部署（Git / 同步）',
      description: '内容仓库中的 Markdown 与图片推送或同步到服务器并完成校验切槽的最近结果。'
    },
    'server-backup': { title: '服务器备份', description: '站点数据库备份任务的最近结果。' },
    'mac-receipt': { title: 'Mac 异地副本', description: '本地异地副本的接收与校验回执。' },
    'giscus-export': { title: '评论导出', description: 'GitHub Discussions 评论导出的采集结果。' },
    storage: { title: '存储容量', description: '服务器存储容量与可用空间的采集状态。' }
  };
</script>

<svelte:head><title>运行记录 · 站长工作台</title></svelte:head>

<main class="operations-page workspace-page">
  <PageHeading
    title="运行记录"
    eyebrow="OPERATIONS / RECORDS"
    description="查看内容同步、备份、异地副本、评论导出与存储状态，展开可核对完整记录时间。"
    meta={'只读记录 · 北京时间'}
  />
  <div class="operation-list">
    {#each data.records as record (record.key)}<Operation {...streams[record.key]} status={record.status} />{/each}
  </div>
  <ContentHealth health={data.contentHealth} />
  <p class="workspace-footnote">
    状态来自任务采集，页面刷新不会触发备份或产生成功记录。备份、回执与恢复由受保护的管理命令执行。
  </p>
</main>

<style>
  .operations-page {
    min-width: 0;
  }
  .operation-list {
    min-width: 0;
  }
  .operations-page .workspace-footnote {
    border-top: 0;
  }
</style>
