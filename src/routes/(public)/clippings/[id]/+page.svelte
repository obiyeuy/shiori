<script lang="ts">
  import NavIcon from '$lib/components/public/NavIcon.svelte';
  import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
  import SavedReply from '$lib/components/public/SavedReply.svelte';
  import { formatDate } from '$lib/presentation/format';
  import '$lib/components/public/clippings.css';
  let { data } = $props();
  const main = $derived(data.sections.find((post) => post.number === 1));
  const replies = $derived(data.sections.filter((post) => post.number !== 1));
  const unresolved = $derived([...new Set(data.sections.flatMap((post) => post.unresolved))]);
  const author = $derived(main?.author || data.clipping.author);
</script>

<svelte:head
  ><title>{data.clipping.title} · 收藏</title><meta name="robots" content="noindex, nofollow, noarchive" /></svelte:head
>
<main class="saved-reader">
  <div class="saved-topline">
    <a href="/clippings">← 返回收藏</a>{#if data.clipping.collection}<a
        href={`/clippings?collection=${encodeURIComponent(data.clipping.collection)}`}>{data.clipping.collection}</a
      >{/if}
  </div>
  <article class="saved-sheet saved-article">
    <header class="saved-article-header">
      <div class="saved-eyebrow"><NavIcon name="bookmark" size={16} /> SAVED TO KEEP</div>
      <h1>{data.clipping.title}</h1>
      <div class="saved-meta">
        {#if data.clipping.source_host}<span>{data.clipping.source_host}</span>{/if}<span>仅自己可见</span><time
          datetime={data.clipping.created_at}
          >收藏于 {formatDate(data.clipping.created_at, { year: 'numeric', month: 'short', day: 'numeric' })}</time
        >{#if data.clipping.archived}<span>已归档</span>{/if}
      </div>
      <p class="saved-source">原作者：{author ? `@${author}` : '见原帖'}</p>
      {#if data.clipping.tags.length}<div class="saved-tags">
          {#each data.clipping.tags as tag}<a href={`/clippings?tag=${encodeURIComponent(tag)}`}>#{tag}</a>{/each}
        </div>{/if}
      <div class="saved-actions">
        {#if data.clipping.source_url}<a
            class="saved-button"
            href={data.clipping.source_url}
            target="_blank"
            rel="noopener noreferrer">查看原帖 ↗</a
          >{/if}{#if replies.length}<a class="saved-button" href="#saved-replies">原帖回复 · {replies.length}</a>{/if}
      </div>
    </header>
    {#if main}<section id="post-1" class="saved-main" aria-label="主楼正文">
        <div class="saved-post-meta">
          <span>主楼</span>{#if main.name || main.author}<span>{main.name || main.author}</span
            >{/if}{#if main.updatedAt}<time datetime={main.updatedAt}
              >{formatDate(main.updatedAt, { year: 'numeric', month: 'short', day: 'numeric' })}</time
            >{/if}
        </div>
        <MarkdownPreview html={main.html} />
      </section>
    {:else}<div class="saved-empty">
        <NavIcon name="bookmark" size={28} />
        <h2>这份收藏还没有正文</h2>
        <p>在 personal-site-content/clippings/ 中补充 Markdown 正文并推送后会自动显示。</p>
      </div>{/if}
  </article>
  {#if replies.length}<section id="saved-replies" class="saved-replies" aria-labelledby="saved-replies-title">
      <header class="saved-replies-heading">
        <h2 id="saved-replies-title">原帖回复 <span>{replies.length}</span></h2>
        <p>这里展示收藏时一并保存的回复。</p>
      </header>
      <div class="saved-replies-list">
        {#each replies as post (`${data.clipping.slug}-${post.number}`)}<SavedReply
            {post}
            isAuthor={post.author === main?.author}
          />{/each}
      </div>
    </section>{/if}
  {#if unresolved.length}<details class="saved-sheet saved-details">
      <summary>未能显示的图片 · {unresolved.length}</summary>
      <p>以下图片地址在收藏目录中找不到对应文件，请检查 Markdown 中的相对路径。</p>
      <ul>
        {#each unresolved as image}<li>{image}</li>{/each}
      </ul>
    </details>{/if}
  {#if data.clipping.notes}<section class="saved-sheet saved-note">
      <h2>自己的笔记</h2>
      <p>{data.clipping.notes}</p>
    </section>{/if}
  {#if data.related.length}<section class="saved-sheet saved-related">
      <h2>接着读 · 同一合集</h2>
      {#each data.related as item}<a href={`/clippings/${encodeURIComponent(item.slug)}`}
          >{item.title}<span aria-hidden="true">→</span></a
        >{/each}
    </section>{/if}
</main>
