<script lang="ts">
  import { enhance } from '$app/forms';
  import { onMount, untrack } from 'svelte';
  import type { SubmitFunction } from '@sveltejs/kit';
  import type { CaptureMode } from '$lib/clippings/types';
  import { modeLabels } from '$lib/clippings/types';
  import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
  import Status from '$lib/components/ui/Status.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { formatDate } from '$lib/presentation/format';
  import '$lib/components/workspace/clippings.css';
  let { data, form } = $props();
  let pending = $state('');
  let captureForm = $state<HTMLFormElement>();
  let mode = $state<CaptureMode>(untrack(() => data.clipping.mode));
  const labels = {
    pending: '待保存正文',
    capturing: '正在保存',
    saved: '已保存',
    partial: '部分保存',
    failed: '尚未保存'
  };
  const time = (value: string) =>
    formatDate(value, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function action(name: string): SubmitFunction {
    return () => {
      pending = name;
      return async ({ update }) => {
        try {
          await update({ reset: false });
        } finally {
          pending = '';
        }
      };
    };
  }
  onMount(() => {
    if (data.autoCapture) captureForm?.requestSubmit();
  });
</script>

<svelte:head><title>{data.version?.title || data.clipping.title} · 收藏库</title></svelte:head>
<main class="clippings-page workspace-page">
  <a class="clipping-back" href="/workspace/clippings">← 返回收藏库</a>
  <a class="clipping-back" href={`/clippings/${data.clipping.id}`}>前台阅读 →</a>
  {#if form?.error}<p class="clipping-notice error" role="alert">{form.error}</p>{/if}
  {#if form?.message}<p class="clipping-notice" role="status">{form.message}</p>{/if}
  {#if data.duplicate}<p class="clipping-notice">这条链接已经收藏，已打开原有记录。</p>{/if}
  {#if pending}<p class="clipping-notice" role="status">
      {pending === 'capture' ? '正在读取正文并转存图片，内容较多时需要稍等。' : '正在保存…'}
    </p>{/if}
  <div class="clipping-layout">
    <article class="clipping-reader">
      <header class="clipping-reader-header">
        <div class="clipping-meta">
          <span>{data.clipping.source_host}</span><Status
            tone={data.clipping.status === 'saved'
              ? 'success'
              : data.clipping.status === 'failed'
                ? 'error'
                : data.clipping.status === 'partial'
                  ? 'warning'
                  : 'neutral'}>{labels[data.clipping.status]}</Status
          ><span>仅自己可见</span>
        </div>
        <h1>{data.version?.title || data.clipping.title}</h1>
        <div class="clipping-meta">
          {#if data.version?.author}<span>原作者：@{data.version.author}</span>{/if}{#if data.version}<span
              >保存于 {time(data.version.created_at)}</span
            ><span>{modeLabels[data.version.manifest.mode]}</span>{/if}
        </div>
        {#if data.version && data.version.id !== data.clipping.current_version_id}<p class="clipping-version-note">
            正在阅读历史版本。<a href={`/workspace/clippings/${data.clipping.id}`}>回到当前版本</a>
          </p>{/if}
        <div class="clipping-actions" style="margin-top:20px">
          <a class="clipping-action" href={data.clipping.source_url} target="_blank" rel="noopener noreferrer"
            >查看原帖 ↗</a
          >{#if data.version}<a
              class="clipping-action"
              href={`/workspace/clippings/${data.clipping.id}/export?version=${data.version.id}`}>导出完整副本</a
            >{/if}
        </div>
      </header>
      {#if data.html}<MarkdownPreview html={data.html} />{:else}<div class="clipping-empty">
          <h2>正文尚未保存</h2>
          <p>保存成功后，即可在这里阅读独立副本。来源需要登录或浏览器验证时，可以手动补录正文。</p>
        </div>{/if}
    </article>
    <aside class="clipping-sidebar">
      <section class="clipping-panel" aria-labelledby="capture-heading">
        <h2 id="capture-heading">保存与更新</h2>
        {#if data.clipping.last_error}<p class="clipping-notice error">{data.clipping.last_error}</p>{/if}
        <form method="POST" action="?/capture" bind:this={captureForm} use:enhance={action('capture')}>
          <label
            >保存范围<Select name="mode" bind:value={mode}
              >{#each Object.entries(modeLabels) as [key, label]}<option value={key}>{label}</option>{/each}</Select
            ></label
          >
          <label
            >额外选择的楼层<input
              name="selection"
              value={data.clipping.selection.join(', ')}
              placeholder="例如：8, 12"
              aria-describedby="selection-help"
            /></label
          >
          <p id="selection-help" class="clipping-help">“指定楼层”会同时保留主楼作为上下文；其他模式按上方范围保存。</p>
          <button class="clipping-action primary" disabled={!!pending}
            >{data.version ? '重新抓取' : '保存全文与图片'}</button
          >
        </form>
        {#if data.version}
          <p class="clipping-help">
            已保存 {data.version.manifest.posts.length} 个楼层或正文片段；{data.version.manifest.images.filter(
              (i) => i.state === 'ready'
            ).length}/{data.version.manifest.images.length} 张图片已转存图床。
          </p>
          {#if data.version.manifest.images.some((i) => i.state === 'failed')}<form
              method="POST"
              action="?/capture"
              use:enhance={action('capture')}
            >
              <input type="hidden" name="imagesOnly" value="yes" /><input
                type="hidden"
                name="mode"
                value={data.version.manifest.mode}
              /><input type="hidden" name="selection" value={data.clipping.selection.join(',')} /><button
                class="clipping-action"
                disabled={!!pending}>只重试失败图片</button
              >
            </form>{/if}
          {#if data.version.manifest.warnings.length || data.version.manifest.images.some((i) => i.state === 'failed')}<details
            >
              <summary>查看保存范围与遗漏</summary>
              <ul>
                {#each data.version.manifest.warnings as warning}<li>
                    {warning}
                  </li>{/each}{#each data.version.manifest.images.filter((i) => i.state === 'failed') as image}<li>
                    {image.alt}：{image.error} ·
                    <a href={image.source} rel="noopener noreferrer" target="_blank">来源</a>
                  </li>{/each}
              </ul>
            </details>{/if}
          <p class="clipping-help">更新会保留历史版本和自己的笔记。图片使用图床直链。</p>
        {/if}
      </section>
      <section class="clipping-panel" aria-labelledby="notes-heading">
        <h2 id="notes-heading">自己的笔记</h2>
        <form method="POST" action="?/organize" use:enhance={action('notes')}>
          <label
            >合集<input
              name="collection"
              value={data.clipping.collection}
              maxlength="100"
              placeholder="把相关帖子放在一起"
            /></label
          >
          <label>标签<input name="tags" value={data.clipping.tags.join(', ')} placeholder="用逗号分隔" /></label>
          <label
            >备注<textarea
              name="notes"
              rows="5"
              maxlength="50000"
              value={data.clipping.notes}
              placeholder="为什么收藏，之后有哪些实践和补充…"></textarea></label
          >
          <label
            >收纳状态<Select name="archived" value={data.clipping.archived ? 'yes' : ''}
              ><option value="">收藏中</option><option value="yes">归档保留</option></Select
            ></label
          >
          <button class="clipping-action" disabled={!!pending}>保存整理与笔记</button>
        </form>
      </section>
      <section class="clipping-panel">
        <details>
          <summary>手动补录与导入</summary>
          <p class="clipping-help">
            网页无法直接读取时，粘贴 Markdown 正文或导入 HTML / Markdown 文件。HTML
            文件中的图片仍需可下载，才能转存图床。
          </p>
          <form method="POST" action="?/manual" enctype="multipart/form-data" use:enhance={action('manual')}>
            <label>标题<input name="title" value={data.clipping.title} maxlength="300" /></label>
            <label>Markdown 正文<textarea name="body" rows="8" placeholder="粘贴正文，可保留图片链接"></textarea></label
            >
            <label
              >或导入文件<input class="clipping-file" name="file" type="file" accept=".html,.htm,.md,.json" /></label
            >
            <details>
              <summary>粘贴原始内容快照</summary><label
                >本站快照 JSON<textarea name="rawSnapshot" rows="5" placeholder="用于恢复或导入已读取的原始内容快照"
                ></textarea></label
              >
            </details>
            <button class="clipping-action" disabled={!!pending}>保存为新版本</button>
          </form>
        </details>
      </section>
      {#if data.version}<section class="clipping-panel">
          <details>
            <summary>历史版本与分享</summary>
            <form method="GET">
              <label
                >阅读版本<Select name="version" value={data.version.id}
                  >{#each data.history as v}<option value={v.id}>{time(v.created_at)}</option>{/each}</Select
                ></label
              ><button class="clipping-action">查看版本</button>
            </form>
            <p>
              <a href={`/workspace/clippings/${data.clipping.id}/export?format=snapshot&version=${data.version.id}`}
                >下载原始内容快照</a
              >
            </p>
            <form method="POST" action="?/resource" use:enhance={action('resource')}>
              <button class="clipping-action" disabled={!!pending}>生成资源草稿</button>
            </form>
            <p class="clipping-help">生成后进入现有编辑器，检查内容并发布后，访客才能阅读。自己的笔记不会带入。</p>
          </details>
        </section>{/if}
      {#if data.related.length}<section class="clipping-panel">
          <h2>同一合集</h2>
          <ul>
            {#each data.related as item}<li><a href={`/workspace/clippings/${item.id}`}>{item.title}</a></li>{/each}
          </ul>
        </section>{/if}
    </aside>
  </div>
</main>
