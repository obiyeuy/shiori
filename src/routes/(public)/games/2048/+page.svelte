<script lang="ts">
  import { onMount } from 'svelte';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import Toy2048 from '$lib/components/public/Toy2048.svelte';
  import MoreGames from '$lib/components/public/games/MoreGames.svelte';
  import '$lib/components/ui/tokens.css';
  let { data } = $props();
  onMount(() => {
    const theme = data.identity?.publicTheme;
    document.documentElement.dataset.color = theme?.accent ?? 'purple';
    try {
      document.documentElement.dataset.theme = localStorage.getItem('theme') ?? theme?.mode ?? 'system';
      document.documentElement.style.setProperty(
        '--palette-hue',
        localStorage.getItem('color-hue') ?? String(theme?.hue ?? 275)
      );
    } catch {
      /* browser preferences are optional */
    }
  });
</script>

<Metadata title="2048" description="独立游戏页面。合并相同数字，挑战 2048。" path="/games/2048" />
<div class="game-app">
  <header class="game-app-header">
    <a href="/games" class="back-link"><span aria-hidden="true">←</span> 返回小游戏</a><a class="site-link" href="/"
      >返回首页</a
    >
  </header>
  <main class="game-main">
    <div class="game-title">
      <span>TAKE A LITTLE BREAK</span>
      <h1>2048</h1>
      <p>只有四个方向，也有无限可能。</p>
    </div>
    <Toy2048 standalone />
    <MoreGames slug="2048" />
  </main>
  <footer>进度自动保存在当前浏览器，随时回来继续。</footer>
</div>

<style>
  .game-app {
    min-height: 100dvh;
    padding: 24px 32px 28px;
    background:
      radial-gradient(ellipse at 80% 0, color-mix(in srgb, var(--primary) 8%, transparent), transparent 60%),
      var(--canvas);
    font-family: var(--font-display);
    color: var(--text);
  }
  .game-app-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: min(100%, 1080px);
    margin: auto;
  }
  .back-link,
  .site-link {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    color: var(--focus);
    font: 0.84rem/1.5 var(--font-display);
    text-decoration: none;
  }
  .site-link {
    color: var(--muted);
  }
  a:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
    border-radius: 6px;
  }
  .game-main {
    max-width: 920px;
    margin: 35px auto 0;
  }
  .game-title {
    margin-bottom: 30px;
  }
  .game-title > span {
    font: 0.64rem/1.5 var(--font-mono);
    letter-spacing: 0.17em;
    color: var(--focus);
  }
  h1 {
    margin: 8px 0 6px;
    font: 700 clamp(3rem, 7vw, 5rem)/1 var(--font-accent);
    letter-spacing: -0.045em;
  }
  .game-title p {
    margin: 10px 0 0;
    color: var(--muted);
    font: 0.88rem/1.7 var(--font-display);
  }
  footer {
    max-width: 920px;
    margin: 28px auto 0;
    color: var(--muted);
    font: 0.75rem/1.7 var(--font-display);
  }
  @media (max-width: 600px) {
    .game-app {
      padding: 14px 16px 24px;
    }
    .game-main {
      margin-top: 22px;
    }
    .game-title {
      margin-bottom: 24px;
    }
    footer {
      margin-top: 22px;
    }
  }
</style>
