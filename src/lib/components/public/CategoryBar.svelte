<script lang="ts">
  let {
    path,
    hasPublicServices = false,
    isOwner = false
  }: { path: string; hasPublicServices?: boolean; isOwner?: boolean } = $props();
  const categories = $derived([
    ['/', '首页'],
    ['/articles', '文章'],
    ['/notes', '笔记'],
    ['/moments', '动态'],
    ['/projects', '作品'],
    ...(isOwner ? [['/clippings', '收藏']] : []),
    ['/games', '小游戏'],
    ...(hasPublicServices ? [['/services', '服务']] : [])
  ]);
  const active = (href: string) => path === href || (href !== '/' && path.startsWith(`${href}/`));
</script>

<nav class="category-bar" aria-label="内容分类">
  {#each categories as [href, label]}<a
      {href}
      class:active={active(href)}
      aria-current={active(href) ? 'page' : undefined}>{label}</a
    >{/each}
  <a
    class="category-more"
    href="/about"
    class:active={active('/about')}
    aria-current={active('/about') ? 'page' : undefined}>关于我 <span aria-hidden="true">↗</span></a
  >
</nav>

<style>
  .category-bar {
    display: flex;
    align-items: center;
    gap: 5px;
    min-height: 54px;
    margin: 0 0 18px;
    padding: 6px 8px;
    border: 0;
    border-radius: 16px;
    background: var(--content-card);
    box-shadow: none;
    overflow-x: auto;
  }
  a {
    display: inline-flex;
    align-items: center;
    min-height: 38px;
    padding: 6px 13px;
    border-radius: 10px;
    color: var(--muted);
    font: 500 0.8125rem/1 var(--font-display);
    text-decoration: none;
    white-space: nowrap;
  }
  a:hover {
    background: var(--soft);
    color: var(--text);
  }
  a.active {
    background: var(--primary);
    color: var(--on-primary);
    box-shadow: 0 4px 10px color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .category-more {
    margin-left: auto;
    color: var(--focus);
  }
  .category-more.active {
    color: var(--on-primary);
  }
  .category-more span {
    margin-left: 4px;
    font-size: 0.8em;
  }
  @media (max-width: 767px) {
    .category-bar {
      margin-bottom: 14px;
    }
    a {
      padding-inline: 11px;
    }
    .category-more {
      margin-left: 0;
    }
  }
</style>
