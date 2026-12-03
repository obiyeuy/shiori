<script lang="ts">
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
  import SavedReply from '$lib/components/public/SavedReply.svelte';
  import { modeLabels } from '$lib/clippings/types';
  import { formatDateTime } from '$lib/presentation/format';
  import '$lib/components/public/clippings.css';
  let { data } = $props();
  const main = $derived(data.sections.find((post) => post.number === 1));
  const replies = $derived(data.sections.filter((post) => post.number !== 1));
  const labels = {
    pending: '待保存正文',
    capturing: '正在保存',
    saved: '已保存',
    partial: '部分保存',
    failed: '待补全正文'
  };
</script>

<svelte:head
  ><title>{data.clipping.title} · 收藏</title><meta name="robots" content="noindex, nofollow, noarchive" /></svelte:head
>
<main class="saved-reader">
  <div class="saved-topline">
    <a href="/clippings">← 返回收藏</a><a href={`/workspace/clippings/${data.clipping.id}`}>整理与更新</a>
  </div>
  <article class="saved-sheet saved-article">
    <header class="saved-article-header">
      <div class="saved-eyebrow"><NavIcon name="bookmark" size={16} /> SAVED TO KEEP</div>
      <h1>{data.clipping.title}</h1>
      <div class="saved-meta">
        <span>{data.clipping.source_host}</span><span>仅自己可见</span><span
          class="saved-status"
          class:incomplete={data.clipping.status !== 'saved'}>{labels[data.clipping.status]}</span
        >
      </div>
      <p class="saved-source">
        原作者：{main?.author ? `@${main.author}` : data.clipping.author ? `@${data.clipping.author}` : '见原帖'} · {modeLabels[
          data.version?.manifest.mode ?? data.clipping.mode
        ]}
      </p>
      <div class="saved-actions">
        <a class="saved-button" href={data.clipping.source_url} target="_blank" rel="noopener noreferrer">查看原帖 ↗</a
        >{#if data.version}<a
            class="saved-button"
            href={`/workspace/clippings/${data.clipping.id}/export?version=${data.version.id}`}>导出完整副本</a
          ><a class="saved-button" href="#saved-replies">已保存回复 · {replies.length}</a>{/if}
      </div>
      {#if data.version}<p class="saved-caption">
          保存于 {formatDateTime(data.version.created_at)} · 图片 {data.version.manifest.images.filter(
            (i) => i.state === 'ready'
          ).length}/{data.version.manifest.images.length} 已转存图床
        </p>{/if}
    </header>
    {#if main}<section id="post-1" class="saved-main" aria-label="主楼正文">
        <div class="saved-post-meta">
          <span
            >{data.version?.manifest.mode === 'selected' && !data.clipping.selection.includes(1)
              ? '主楼 · 上下文'
              : '主楼'}</span
          ><span>{main.name || main.author}</span>{#if main.updatedAt}<time datetime={main.updatedAt}
              >{formatDateTime(main.updatedAt)}</time
            >{/if}
        </div>
        <MarkdownPreview html={main.html} />
      </section>
    {:else}<div class="saved-empty">
        <NavIcon name="bookmark" size={28} />
        <h2>正文还没有保存下来</h2>
        <p>{data.clipping.last_error || '请在已登录论坛的浏览器中打开原帖，使用油猴“仅保存到个人站”保存。'}</p>
        <a class="saved-button" href={data.clipping.source_url} target="_blank" rel="noopener noreferrer"
          >打开原帖采集 ↗</a
        ><a class="saved-button" href="/workspace/clippings/connector">查看脚本安装与配对</a>
      </div>{/if}
  </article>
  <section id="saved-replies" class="saved-replies" aria-labelledby="saved-replies-title">
    <header class="saved-replies-heading">
      <h2 id="saved-replies-title">原帖回复 <span>{replies.length}</span></h2>
      <p>这里展示收藏时一并保存的回复。</p>
    </header>
    <div class="saved-replies-list">
      {#each replies as post (`${data.clipping.id}-${data.version?.id}-${post.number}`)}<SavedReply
          {post}
          isAuthor={post.author === main?.author}
        />{:else}<div class="saved-sheet saved-empty">
          <p>
            {data.version
              ? '这份副本没有保存其他楼层。需要时，在原帖选择“全部可见楼层”或指定楼层后重新保存。'
              : '保存正文后，随帖收藏的回复也会显示在这里。'}
          </p>
        </div>{/each}
    </div>
  </section>
  {#if data.version && (data.clipping.status !== 'saved' || data.version.manifest.warnings.length)}<details
      class="saved-sheet saved-details"
    >
      <summary>保存范围与遗漏</summary>
      <p>
        当前保存了 {data.version.manifest.posts.length} 个楼层／正文片段，范围为“{modeLabels[
          data.version.manifest.mode
        ]}”。
      </p>
      <ul>
        {#each data.version.manifest.warnings as warning}<li>
            {warning}
          </li>{/each}{#each data.version.manifest.images.filter((image) => image.state !== 'ready') as image}<li>
            图片未保存：{image.alt} · {image.error}
          </li>{/each}
      </ul>
      <a href="/workspace/clippings/connector">用登录后的浏览器补全 →</a>
    </details>{/if}
  {#if data.clipping.notes}<section class="saved-sheet saved-note">
      <h2>自己的笔记</h2>
      <p>{data.clipping.notes}</p>
    </section>{/if}
  {#if data.related.length}<section class="saved-sheet saved-related">
      <h2>接着读 · 同一合集</h2>
      {#each data.related as item}<a href={`/clippings/${item.id}`}>{item.title}<span aria-hidden="true">→</span></a
        >{/each}
    </section>{/if}
</main>
