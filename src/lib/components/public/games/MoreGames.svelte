<script lang="ts">
  import { games } from '$lib/games/catalog';
  let { slug }: { slug: string } = $props();
  const position = $derived(games.findIndex((entry) => entry.slug === slug));
  const previous = $derived(games[(position - 1 + games.length) % games.length]);
  const next = $derived(games[(position + 1) % games.length]);
</script>

<nav class="more-games" aria-label="其他小游戏">
  <a href={`/games/${previous.slug}`}
    ><span class="arrow" aria-hidden="true">←</span><span><small>上一款</small>{previous.title}</span></a
  >
  <a class="forward" href={`/games/${next.slug}`}
    ><span><small>下一款</small>{next.title}</span><span class="arrow" aria-hidden="true">→</span></a
  >
</nav>

<style>
  .more-games {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-top: 30px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
    font-family: var(--font-display);
  }
  a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--content-card);
    color: var(--text);
    font: 500 0.86rem/1.4 var(--font-display);
    text-decoration: none;
  }
  a:hover {
    border-color: var(--focus);
    color: var(--focus);
  }
  a:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
  }
  .forward {
    text-align: right;
  }
  small {
    display: block;
    color: var(--muted);
    font: 0.62rem/1.4 var(--font-display);
  }
  .arrow {
    color: var(--focus);
    font-family: var(--font-accent);
  }
  @media (max-width: 600px) {
    .more-games {
      margin-top: 22px;
      padding-top: 14px;
    }
    a {
      flex: 1 1 0;
      min-width: 0;
      padding: 8px 10px;
      font-size: 0.8rem;
    }
    .forward {
      justify-content: flex-end;
    }
  }
</style>
