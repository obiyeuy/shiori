<script lang="ts">
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  let { data } = $props();
</script>

<svelte:head><title>评论设置 · 站长工作台</title></svelte:head>

<main class="management-page comments-page workspace-page">
  <PageHeading
    title="评论设置"
    eyebrow="DISCUSSION CONTROL"
    description="评论由 GitHub Discussions 管理，本站没有待审核队列或实时未读统计。"
  />

  <section class="configuration" aria-labelledby="comments-config-heading">
    <h2 id="comments-config-heading" class="sr-only">评论配置</h2>
    <p class="config-status" role="status" aria-live="polite" aria-atomic="true">
      当前配置：{data.config ? '已配置' : '未配置或已关闭'}
    </p>
    <a href="/workspace/settings">在公开站设置中修改</a>
    {#if data.config}
      <p>
        <a href={`https://github.com/${data.config.repo}/discussions`} target="_blank" rel="noopener noreferrer">
          <span>前往 GitHub Discussions 管理</span>
          <span aria-hidden="true">↗</span>
          <span class="sr-only">（在新窗口打开）</span>
        </a>
      </p>
    {/if}
  </section>

  <section aria-labelledby="recent-content-heading">
    <h2 id="recent-content-heading">最近编辑的内容</h2>
    <p id="recent-content-help">以下为草稿开关；修改后发布才影响公开详情。尚未确认的 Discussion 不生成直达链接。</p>
    <ul aria-label="最近编辑的内容评论状态" aria-describedby="recent-content-help">
      {#each data.items as item}
        <li>
          <a href={`/workspace/content/${item.id}/edit`}>{item.title}</a>
          <span class="comment-state"> · 评论{item.enabled ? '开启' : '关闭'}</span>
        </li>
      {/each}
    </ul>
    {#if !data.items.length}
      <p role="status" aria-live="polite">还没有可设置评论的文章、笔记或作品。</p>
    {/if}
  </section>
</main>

<style>
  .management-page {
    max-width: 960px !important;
    overflow-wrap: anywhere;
    display: grid;
    gap: 14px;
  }

  .configuration {
    display: grid;
    gap: 8px;
    padding: 16px 18px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  .configuration p {
    margin: 0;
  }
  .configuration a {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    font-weight: 600;
    text-decoration: none;
  }
  section[aria-labelledby='recent-content-heading'] {
    padding: 16px 18px;
    border: 1px solid var(--glass-border);
    border-radius: 15px;
    background: var(--glass-bg);
    box-shadow: var(--glass-shadow);
    backdrop-filter: blur(var(--glass-blur));
  }
  section[aria-labelledby='recent-content-heading'] h2 {
    margin: 0 0 6px;
  }
  #recent-content-help {
    margin: 0 0 12px;
    color: var(--muted);
    font-size: 12.5px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 12px;
    border: 1px solid var(--glass-line);
    border-radius: 10px;
    background: var(--glass-bg-subtle);
    overflow-wrap: anywhere;
  }
  li a {
    font-weight: 600;
    color: var(--text);
    text-decoration: none;
  }
  li a:hover {
    color: var(--primary);
  }
  .comment-state {
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
