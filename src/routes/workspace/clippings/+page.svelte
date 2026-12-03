<script lang="ts">
  import { enhance } from '$app/forms';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Status from '$lib/components/ui/Status.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { modeLabels } from '$lib/clippings/types';
  import { formatDate } from '$lib/presentation/format';
  import '$lib/components/workspace/clippings.css';
  let { data, form } = $props();
  let adding = $state(false);
  const labels = {
    pending: '待保存正文',
    capturing: '正在保存',
    saved: '已保存',
    partial: '部分保存',
    failed: '尚未保存'
  };
  function pageHref(page: number) {
    const p = new URLSearchParams(
      Object.entries(data.filter)
        .filter(([k, v]) => k !== 'page' && v !== false && v !== '')
        .map(([k, v]) => [k, String(v)])
    );
    if (data.filter.archived) p.set('archived', 'yes');
    p.set('page', String(page));
    return `?${p}`;
  }
</script>

<svelte:head><title>收藏库 · 工作台</title></svelte:head>
<main class="clippings-page workspace-page">
  <PageHeading title="收藏库" eyebrow="THE READING SHELF" description="把有用的内容留下，慢慢读，随时找。">
    {#snippet actions()}<a class="clipping-action" href="/clippings">前台阅读收藏</a><a
        class="clipping-action"
        href="/workspace/clippings/connector">连接油猴脚本</a
      >{/snippet}
  </PageHeading>
  {#if form?.error}<p class="clipping-notice error" role="alert">{form.error}</p>{/if}
  {#if form?.message}<p class="clipping-notice" role="status">{form.message}</p>{/if}
  <div class="clipping-layout">
    <section aria-label="我的收藏">
      <div class="clipping-statline">
        <span><strong>{data.facets.count}</strong>篇收藏</span><span
          ><strong>{data.facets.hosts.length}</strong>个来源</span
        >{#if data.facets.attention}<span><strong>{data.facets.attention}</strong>篇待补全</span>{/if}
      </div>
      <form class="clipping-filters" method="GET">
        <label class="clipping-search"
          >搜索收藏<input
            name="q"
            value={data.filter.q}
            placeholder="搜索标题、正文或自己的笔记"
            maxlength="200"
          /></label
        >
        <label
          >来源<Select name="host" value={data.filter.host}
            ><option value="">全部来源</option>{#each data.facets.hosts as host}<option value={host.source_host}
                >{host.source_host}</option
              >{/each}</Select
          ></label
        >
        <label
          >合集<Select name="collection" value={data.filter.collection}
            ><option value="">全部合集</option>{#each data.facets.collections as group}<option value={group.collection}
                >{group.collection}</option
              >{/each}</Select
          ></label
        >
        <label
          >保存情况<Select name="status" value={data.filter.status}
            ><option value="">全部状态</option>{#each Object.entries(labels) as [key, label]}<option value={key}
                >{label}</option
              >{/each}</Select
          ></label
        >
        <label
          >标签<Select name="tag" value={data.filter.tag}
            ><option value="">全部标签</option>{#each data.facets.tags as tag}<option value={tag.tag}>{tag.tag}</option
              >{/each}</Select
          ></label
        >
        <label
          >收纳<Select name="archived" value={data.filter.archived ? 'yes' : ''}
            ><option value="">收藏中</option><option value="yes">已归档</option></Select
          ></label
        >
        <button class="clipping-action" type="submit">筛选</button>
      </form>
      <div class="clipping-list">
        {#each data.items as item (item.id)}
          <article class="clipping-entry">
            <div class="clipping-meta">
              <span>{item.source_host}</span><Status
                tone={item.status === 'saved'
                  ? 'success'
                  : item.status === 'failed'
                    ? 'error'
                    : item.status === 'partial'
                      ? 'warning'
                      : 'neutral'}>{labels[item.status]}</Status
              >{#if item.collection}<span>{item.collection}</span>{/if}
            </div>
            <h2><a href={`/clippings/${item.id}`}>{item.title}</a></h2>
            <p>{item.excerpt || item.last_error || '链接已收录，打开条目后保存全文。'}</p>
            <div class="clipping-meta">
              {#if item.author}<span>@{item.author}</span>{/if}<span>{modeLabels[item.mode]}</span><span
                >{item.image_count - item.failed_images}/{item.image_count} 张图片已保存</span
              ><time>{formatDate(item.updated_at, { year: 'numeric', month: 'short', day: 'numeric' })}</time>
            </div>
            {#if item.tags.length}<div class="clipping-tags">
                {#each item.tags as tag}<a href={`?tag=${encodeURIComponent(tag)}`}>#{tag}</a>{/each}
              </div>{/if}
          </article>
        {:else}
          <div class="clipping-empty">
            <h2>{data.facets.count ? '没有找到匹配的收藏' : '从一条值得留下的链接开始'}</h2>
            <p>{data.facets.count ? '换个关键词或筛选条件再试试。' : '保存正文与图片副本，让以后想看的内容还在。'}</p>
          </div>
        {/each}
      </div>
      {#if data.total > 20}<nav class="clipping-pager" aria-label="收藏分页">
          {#if data.page > 1}<a href={pageHref(data.page - 1)}>← 上一页</a>{:else}<span></span>{/if}<span
            >第 {data.page} 页 · 共 {data.total} 篇</span
          >{#if data.page * 20 < data.total}<a href={pageHref(data.page + 1)}>下一页 →</a>{/if}
        </nav>{/if}
    </section>
    <aside class="clipping-panel clipping-add">
      <h2>留一份副本</h2>
      <p class="clipping-help">粘贴网页链接，保存以后还想读的内容。</p>
      <form
        method="POST"
        action="?/add"
        use:enhance={() => {
          adding = true;
          return async ({ update }) => {
            try {
              await update({ reset: false });
            } finally {
              adding = false;
            }
          };
        }}
      >
        <label
          >网页链接<textarea
            name="urls"
            required
            rows="4"
            placeholder="https://linux.do/t/topic/…"
            aria-describedby="links-help"></textarea></label
        >
        <p class="clipping-help" id="links-help">支持一次添加多条，每行一条。相同链接会打开已有收藏。</p>
        <label
          >保存范围<Select name="mode"
            ><option value="auto">自动 · 带楼层链接时保存指定回复</option><option value="author">主楼与作者补充</option
            ><option value="main">仅主楼</option><option value="selected">指定楼层与主楼上下文</option><option
              value="all">全部可见楼层</option
            ></Select
          ></label
        >
        <details>
          <summary>更多整理选项</summary><label>指定楼层<input name="selection" placeholder="例如：8, 12" /></label
          ><label
            >合集<input
              name="collection"
              maxlength="100"
              placeholder="例如：境外支付资料"
              list="collection-names"
            /></label
          ><datalist id="collection-names"
            >{#each data.facets.collections as group}<option value={group.collection}></option>{/each}</datalist
          >
        </details>
        <button class="clipping-action primary" disabled={adding}>{adding ? '正在收录…' : '添加收藏'}</button>
        <p class="clipping-help">正文仅自己可见。图片转存到已配置的图床，使用图床直链；保存结果会列出遗漏。</p>
      </form>
      <details style="margin-top:24px">
        <summary>导入 Markdown 文件</summary>
        <form
          method="POST"
          action="?/import"
          enctype="multipart/form-data"
          use:enhance={() => {
            adding = true;
            return async ({ update }) => {
              try {
                await update({ reset: false });
              } finally {
                adding = false;
              }
            };
          }}
        >
          <label>Markdown 文件<input type="file" name="file" accept=".md" required /></label>
          <label>原文链接<input type="url" name="url" placeholder="文件包含“来源”时可留空" /></label>
          <button class="clipping-action" disabled={adding}>{adding ? '正在导入…' : '导入并转存图片'}</button>
        </form>
      </details>
    </aside>
  </div>
</main>
