<script lang="ts">
  let {
    context
  }: {
    context?: {
      total?: number;
      attention?: number;
      posts?: { number: number; name: string }[];
      related?: { id: string; title: string }[];
    };
  } = $props();
</script>

<aside class="clipping-context" aria-label="收藏阅读导航">
  <section>
    <p class="kicker">MY READING SHELF</p>
    <h2>自己的收藏</h2>
    <p>登录后仅自己可见</p>
    {#if context?.total !== undefined}<p>{context.total} 篇收藏 · {context.attention || 0} 篇待补全</p>{/if}
    <a href="/clippings">全部收藏</a><a href="/workspace/clippings/connector">连接油猴脚本</a><a
      href="/workspace/clippings">整理与导入</a
    >
  </section>
  {#if context?.posts?.length}<section>
      <h2>已保存楼层</h2>
      <nav aria-label="已保存楼层">
        {#each context.posts as post}<a href={`#post-${post.number}`}
            ><span>{post.number === 1 ? '主楼' : `第 ${post.number} 楼`}</span><small>{post.name}</small></a
          >{/each}
      </nav>
    </section>{/if}
  {#if context?.related?.length}<section>
      <h2>同一合集</h2>
      {#each context.related as item}<a href={`/clippings/${item.id}`}>{item.title}</a>{/each}
    </section>{/if}
</aside>

<style>
  .clipping-context {
    position: sticky;
    top: 86px;
    min-width: 0;
    font-family: var(--font-display);
  }
  section {
    background: var(--content-card);
    border: 1px solid var(--card-line);
    border-radius: 18px;
    padding: 20px;
    margin-bottom: 16px;
  }
  h2 {
    font-size: 0.95rem;
    margin: 0 0 12px;
  }
  .kicker {
    font-size: 0.68rem;
    letter-spacing: 0.1em;
    color: var(--primary);
  }
  p,
  small {
    font-size: 0.78rem;
    color: var(--muted);
    line-height: 1.6;
  }
  a {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-height: 44px;
    align-items: center;
    color: var(--text);
    font-size: 0.84rem;
    text-decoration: none;
    overflow-wrap: anywhere;
  }
  a:hover {
    color: var(--focus);
  }
  nav {
    max-height: 45vh;
    overflow: auto;
  }
  nav a {
    justify-content: space-between;
    border-bottom: 1px solid var(--line);
  }
</style>
