<script lang="ts">
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { modeLabels } from '$lib/clippings/types';
  import { formatDate } from '$lib/presentation/format';
  import '$lib/components/public/clippings.css';
  let { data } = $props();
  const labels = {
    pending: '待保存正文',
    capturing: '正在保存',
    saved: '已保存',
    partial: '部分保存',
    failed: '待补全正文'
  };
  function href(page: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(data.filter))
      if (key !== 'page' && value) params.set(key, key === 'archived' ? 'yes' : String(value));
    params.set('page', String(page));
    return `?${params}`;
  }
</script>

<svelte:head><title>收藏 · 我的阅读架</title><meta name="robots" content="noindex, nofollow, noarchive" /></svelte:head>
<main class="saved-library">
  <header class="saved-sheet saved-intro">
    <div class="saved-eyebrow"><NavIcon name="bookmark" size={16} /> MY READING SHELF</div>
    <h1>收藏</h1>
    <p>读过的好内容，留一份自己的副本。</p>
    <div class="saved-meta">
      <span>仅自己可见</span><span>{data.facets.count} 篇收藏</span><a href="/workspace/clippings/connector"
        >连接油猴脚本 →</a
      >
    </div>
  </header>
  <form class="saved-sheet saved-filter" method="GET" aria-label="筛选收藏">
    <label class="saved-search"
      >搜索收藏<input name="q" value={data.filter.q} placeholder="标题、正文或自己的笔记" maxlength="200" /></label
    >
    <label
      >合集<Select name="collection" value={data.filter.collection}
        ><option value="">全部合集</option>{#each data.facets.collections as group}<option value={group.collection}
            >{group.collection}</option
          >{/each}</Select
      ></label
    >
    <label
      >来源<Select name="host" value={data.filter.host}
        ><option value="">全部来源</option>{#each data.facets.hosts as host}<option value={host.source_host}
            >{host.source_host}</option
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
      >保存情况<Select name="status" value={data.filter.status}
        ><option value="">全部状态</option>{#each Object.entries(labels) as [value, label]}<option {value}
            >{label}</option
          >{/each}</Select
      ></label
    >
    <label
      >收纳<Select name="archived" value={data.filter.archived ? 'yes' : ''}
        ><option value="">收藏中</option><option value="yes">已归档</option></Select
      ></label
    >
    <button class="saved-button">筛选</button>
  </form>
  <section class="saved-items" aria-label="我的收藏">
    {#each data.items as item (item.id)}<article class="saved-sheet saved-item">
        <div class="saved-meta">
          <span>{item.source_host}</span>{#if item.collection}<a
              href={`?collection=${encodeURIComponent(item.collection)}`}>{item.collection}</a
            >{/if}<span class="saved-status" class:incomplete={item.status !== 'saved'}>{labels[item.status]}</span>
        </div>
        <h2><a href={`/clippings/${item.id}`}>{item.title}</a></h2>
        <p class="saved-excerpt">{item.excerpt || item.last_error || '链接已收录，正文尚未保存。'}</p>
        <div class="saved-meta">
          {#if item.author}<span>@{item.author}</span>{/if}<span>{modeLabels[item.mode]}</span><span
            >{item.image_count - item.failed_images}/{item.image_count} 张图片</span
          ><time datetime={item.created_at}
            >{formatDate(item.created_at, { year: 'numeric', month: 'short', day: 'numeric' })}</time
          >
        </div>
        {#if item.tags.length}<div class="saved-tags">
            {#each item.tags as tag}<a href={`?tag=${encodeURIComponent(tag)}`}>#{tag}</a>{/each}
          </div>{/if}
      </article>{:else}<div class="saved-sheet saved-empty">
        <NavIcon name="bookmark" size={28} />
        <h2>{data.facets.count ? '没有符合条件的收藏' : '把想再读的内容留下来'}</h2>
        <p>
          {data.facets.count
            ? '换一个关键词，或清除筛选条件。'
            : '在帖子里使用个人站版油猴脚本保存，正文和回复会出现在这里。'}
        </p>
        <a class="saved-button" href={data.facets.count ? '/clippings' : '/workspace/clippings/connector'}
          >{data.facets.count ? '查看全部收藏' : '连接油猴脚本'}</a
        >
      </div>{/each}
  </section>
  {#if data.total > 20}<nav class="saved-pagination" aria-label="收藏分页">
      {#if data.page > 1}<a class="saved-button" href={href(data.page - 1)}>上一页</a>{/if}<span
        >第 {data.page} 页 · 共 {data.total} 篇</span
      >{#if data.page * 20 < data.total}<a class="saved-button" href={href(data.page + 1)}>下一页</a>{/if}
    </nav>{/if}
</main>
