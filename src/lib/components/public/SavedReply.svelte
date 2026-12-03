<script lang="ts">
  import { onMount } from 'svelte';
  import MarkdownPreview from '$lib/components/editor/MarkdownPreview.svelte';
  import NavIcon from './NavIcon.svelte';
  import { formatDate, formatDateTime } from '$lib/presentation/format';
  let {
    post,
    isAuthor = false
  }: {
    post: {
      number: number;
      name: string;
      author: string;
      html: string;
      url: string;
      updatedAt: string | null;
      preview: string;
      collapsible: boolean;
    };
    isAuthor?: boolean;
  } = $props();
  let expanded = $state(false);
  onMount(() => {
    const reveal = () => {
      if (location.hash === `#post-${post.number}`) expanded = true;
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  });
</script>

<article id={`post-${post.number}`} class="saved-reply" aria-labelledby={`reply-title-${post.number}`}>
  <header class="saved-reply-header">
    <span class="saved-avatar" aria-hidden="true">{(post.name || post.author || '?').slice(0, 1)}</span>
    <h3 id={`reply-title-${post.number}`}>{post.name || post.author}</h3>
    {#if isAuthor}<span class="saved-author">楼主</span>{/if}
    {#if post.updatedAt}<time datetime={post.updatedAt} title={formatDateTime(post.updatedAt)}
        >{formatDate(post.updatedAt, { month: 'numeric', day: 'numeric' })}</time
      >{/if}
    <div class="saved-reply-links">
      <a class="saved-floor" href={`#post-${post.number}`} aria-label={`定位第 ${post.number} 楼`}>#{post.number}</a><a
        class="saved-original-reply"
        href={post.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`查看原帖第 ${post.number} 楼`}>原帖 ↗</a
      >
    </div>
  </header>
  <div class="saved-reply-body">
    {#if post.collapsible}<details bind:open={expanded}>
        <summary
          ><span class="saved-reply-preview">{post.preview || '这条回复包含图片或代码，展开查看。'}</span><span
            class="saved-reply-toggle"
            ><span class="when-closed">展开全文</span><span class="when-open">收起回复</span><NavIcon
              name="collapse"
              size={14}
            /></span
          ></summary
        >
        <MarkdownPreview html={post.html} />
      </details>{:else}<MarkdownPreview html={post.html} />{/if}
  </div>
</article>
