<script lang="ts">
  import ContentList from '$lib/components/public/ContentList.svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import { demoContentCovers } from '$lib/components/public/demo-content-covers';
  let { data } = $props();
</script>

<Metadata title="记录好奇，慢慢生长" description={data.identity.intro} path="/" />
<main class="home">
  <nav class="home-category-bar" aria-label="首页分类">
    <a class="active" href="/" aria-current="page">首页</a><a href="/articles">文章</a><a href="/notes">笔记</a><a
      href="/moments">动态</a
    ><a href="/projects">作品</a><a href="/games">小游戏</a><a class="category-more" href="/about"
      >关于我 <span aria-hidden="true">↗</span></a
    >
  </nav>

  <section id="latest" class="latest">
    <div class="heading">
      <div><h2>最近的记录</h2></div>
      <a href="/updates">全部记录 ↗</a>
    </div>
    <ContentList items={data.updates} variant="home" fullWidth demoCovers={demoContentCovers} />
  </section>
  {#if data.featured.length}<section class="content-section featured-section">
      <div class="heading">
        <div><h2>值得再读</h2></div>
        <a href="/articles">更多文章 ↗</a>
      </div>
      <ContentList items={data.featured} variant="featured" eagerCount={0} fullWidth demoCovers={demoContentCovers} />
    </section>{/if}
  {#if data.projects.length}<section class="content-section projects-section">
      <div class="heading">
        <div><h2>把想法做出来</h2></div>
        <a href="/projects">全部作品 ↗</a>
      </div>
      <ContentList items={data.projects} variant="projects" eagerCount={0} fullWidth demoCovers={demoContentCovers} />
    </section>{/if}
  {#if data.tools.length}<section class="content-section tools-section">
      <div class="heading">
        <div><h2>顺手的工具</h2></div>
        <a href="/tools">工具箱 ↗</a>
      </div>
      <ContentList items={data.tools} eagerCount={0} fullWidth demoCovers={demoContentCovers} />
    </section>{/if}
</main>

<style>
  .home {
    max-width: none;
    margin: 0;
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 0;
  }
  .home-category-bar {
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
  .home-category-bar a {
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
  .home-category-bar a:hover {
    background: var(--soft);
    color: var(--text);
  }
  .home-category-bar a.active {
    background: var(--primary);
    color: var(--on-primary);
    box-shadow: 0 4px 10px color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .home-category-bar .category-more {
    margin-left: auto;
    color: var(--focus);
  }
  .home-category-bar .category-more span {
    margin-left: 4px;
    font-size: 0.8em;
  }
  .latest,
  .content-section {
    max-width: none;
    margin-inline: auto;
  }
  .latest {
    min-width: 0;
    background: transparent;
    border-top: 0;
    border-radius: 0;
    padding: 0 0 4px;
    scroll-margin-top: 84px;
  }
  .heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }
  h2 {
    font: 600 1rem/1.5 var(--font-display);
    color: var(--muted);
    margin: 0;
  }
  .heading a {
    font-size: 0.8125rem;
    text-decoration: none;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .content-section {
    margin-top: 18px;
    padding: 16px 0 0;
    border-top: 1px solid var(--line);
  }
  .content-section .heading {
    margin-bottom: 14px;
  }
  @media (min-width: 761px) {
    .home-category-bar {
      display: none;
    }
  }
  @media (max-width: 767px) {
    .home-category-bar {
      margin-bottom: 14px;
    }
    .home-category-bar a {
      padding-inline: 11px;
    }
    .home-category-bar .category-more {
      margin-left: 0;
    }
    .latest,
    .content-section {
      max-width: 100%;
    }
    .latest {
      padding: 0;
    }
    .heading h2 {
      font-size: 0.9375rem;
    }
    .content-section {
      margin-top: 20px;
      padding-top: 16px;
    }
  }
</style>
