<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { page } from '$app/state';
  import Metadata from '$lib/components/public/Metadata.svelte';
  import { publicThemeBootstrap } from '$lib/components/ui/theme-bootstrap';
  import MoreGames from '$lib/components/public/games/MoreGames.svelte';
  import { gameBySlug, gameNumber } from '$lib/games/catalog';
  import '$lib/components/ui/tokens.css';

  let {
    slug,
    eyebrow,
    intro,
    notes = [],
    children
  }: { slug: string; eyebrow: string; intro: string; notes?: string[]; children: Snippet } = $props();
  const game = $derived(gameBySlug(slug));
  const number = $derived(gameNumber(slug));
  const themeBootstrap = $derived(
    publicThemeBootstrap(page.data.identity?.publicTheme ?? { accent: 'purple', hue: 275, mode: 'system' })
  );
  let shell: HTMLDivElement;

  onMount(() => {
    // The inline theme script does not run after client-side navigation, so apply the same values here.
    const theme = page.data.identity?.publicTheme;
    const root = document.documentElement;
    root.dataset.color = theme?.accent ?? 'purple';
    try {
      const mode = localStorage.getItem('theme');
      const hue = localStorage.getItem('color-hue');
      root.dataset.theme = mode && ['system', 'light', 'dark'].includes(mode) ? mode : (theme?.mode ?? 'system');
      root.style.setProperty(
        '--palette-hue',
        hue !== null && Number.isFinite(Number(hue)) ? String(Number(hue)) : String(theme?.hue ?? 275)
      );
    } catch {
      /* browser preferences are optional */
    }
    // A control clicked with a mouse or finger hands focus back to the page, so Space and Enter
    // keep driving the game instead of pressing that control again. Keyboard users keep focus,
    // and board cells keep it for arrow-key moves.
    const release = (event: MouseEvent) => {
      if (event.detail === 0 || !(event.target instanceof Element)) return;
      const control = event.target.closest('button');
      if (control && !control.closest('[role="grid"]')) control.blur();
    };
    shell.addEventListener('click', release);
    return () => shell.removeEventListener('click', release);
  });
</script>

<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>
<Metadata title={`${game.title} · ${game.kind}`} description={game.description} path={`/games/${slug}`} />
<div bind:this={shell} class="game-shell">
  <header class="shell-nav">
    <a href="/games"><span aria-hidden="true">←</span> 返回小游戏</a><span>PLAYROOM / {number}</span>
  </header>
  <main class="shell-main">
    <div class="shell-heading">
      <p class="eyebrow">{eyebrow}</p>
      <h1>{game.title}<span>{game.english}</span></h1>
      <p class="intro">{intro}</p>
    </div>
    {@render children()}
    {#if notes.length}
      <div class="field-notes">
        {#each notes as note, index (note)}<p><span>{String(index + 1).padStart(2, '0')}</span>{note}</p>{/each}
      </div>
    {/if}
    <MoreGames {slug} />
  </main>
  <footer>MADE FOR A LITTLE BREAK <span>·</span> {game.title}</footer>
</div>

<style>
  .game-shell {
    min-height: 100dvh;
    padding: 22px 32px 30px;
    background:
      radial-gradient(ellipse at 85% 0, color-mix(in srgb, var(--primary) 7%, transparent), transparent 55%),
      var(--canvas);
    color: var(--text);
    font-family: var(--font-display);
  }
  .shell-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    max-width: 1080px;
    margin: auto;
  }
  .shell-nav a {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    color: var(--focus);
    font: 0.8rem/1.5 var(--font-display);
    text-decoration: none;
  }
  .shell-nav > span {
    color: var(--muted);
    font: 0.58rem/1.5 var(--font-mono);
    letter-spacing: 0.12em;
  }
  .shell-main {
    max-width: 920px;
    margin: 36px auto 0;
  }
  .shell-heading {
    margin-bottom: 24px;
  }
  .eyebrow {
    margin: 0 0 10px;
    color: var(--focus);
    font: 0.58rem/1.5 var(--font-mono);
    letter-spacing: 0.16em;
  }
  h1 {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin: 0;
    font: 500 2.6rem/1.3 var(--font-display);
  }
  h1 span {
    color: var(--muted);
    font: 400 1.02rem/1.5 var(--font-accent);
    letter-spacing: -0.02em;
  }
  .intro {
    margin: 8px 0 0;
    color: var(--muted);
    font: 0.82rem/1.8 var(--font-display);
  }
  .field-notes {
    display: flex;
    justify-content: space-between;
    gap: 20px;
    margin-top: 22px;
  }
  .field-notes p {
    display: flex;
    gap: 8px;
    margin: 0;
    color: var(--muted);
    font: 0.7rem/1.8 var(--font-display);
  }
  .field-notes span {
    color: var(--focus);
    font: 0.54rem/2.4 var(--font-mono);
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin: 42px auto 0;
    color: var(--muted);
    font: 0.53rem/1.5 var(--font-mono);
    letter-spacing: 0.09em;
  }
  footer span {
    color: var(--focus);
  }
  a:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
    border-radius: 6px;
  }

  /*
   * Shared game kit. Pages compose these classes; board-specific styles stay in each page.
   * :where() keeps the scope at zero specificity, so a page's scoped rule always wins over the kit.
   */
  :where(.game-shell) :global(.gk-cabinet) {
    position: relative;
    overflow: hidden;
    border: 1px solid var(--card-line);
    border-radius: 18px;
    background: var(--content-card);
    box-shadow: 0 12px 40px color-mix(in srgb, var(--text) 4%, transparent);
  }
  :where(.game-shell) :global(.gk-bar) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 16px;
    padding: 14px 22px;
  }
  :where(.game-shell) :global(.gk-stats) {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 26px;
  }
  :where(.game-shell) :global(.gk-stat) {
    display: grid;
    gap: 5px;
    color: var(--muted);
    font: 0.66rem/1.4 var(--font-display);
  }
  :where(.game-shell) :global(.gk-stat strong) {
    color: var(--text);
    font: 500 1.4rem/1 var(--font-accent);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.03em;
  }
  :where(.game-shell) :global(.gk-actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  :where(.game-shell) :global(.gk-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 44px;
    padding: 8px 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    color: var(--text);
    font: 0.74rem/1.4 var(--font-display);
    cursor: pointer;
  }
  :where(.game-shell) :global(.gk-btn:hover) {
    background: var(--soft);
  }
  :where(.game-shell) :global(.gk-btn.primary) {
    border-color: transparent;
    background: var(--primary);
    color: var(--on-primary);
  }
  :where(.game-shell) :global(.gk-btn.primary:hover) {
    background: var(--focus);
  }
  :where(.game-shell) :global(.gk-btn:disabled) {
    opacity: 0.45;
    background: var(--surface);
    color: var(--muted);
    cursor: default;
  }
  :where(.game-shell) :global(.gk-btn[aria-pressed='true']) {
    border-color: var(--focus);
    background: var(--soft);
    color: var(--focus);
  }
  :where(.game-shell) :global(.gk-btn svg) {
    width: 18px;
    height: 18px;
    flex: none;
  }
  :where(.game-shell) :global(.gk-segment) {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }
  :where(.game-shell) :global(.gk-segment button) {
    min-height: 38px;
    padding: 6px 12px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: var(--muted);
    font: 0.72rem/1.3 var(--font-display);
    cursor: pointer;
  }
  :where(.game-shell) :global(.gk-segment button:hover) {
    background: var(--soft);
    color: var(--text);
  }
  :where(.game-shell) :global(.gk-segment button[aria-pressed='true']) {
    background: var(--primary);
    color: var(--on-primary);
  }
  :where(.game-shell) :global(.gk-stage) {
    position: relative;
    display: grid;
    place-items: center;
    padding: 20px 22px;
    border-block: 1px solid var(--card-line);
    background:
      radial-gradient(color-mix(in srgb, var(--primary) 9%, transparent) 0.7px, transparent 0.7px) 0 0 / 14px 14px,
      color-mix(in srgb, var(--primary) 4%, var(--canvas));
  }
  :where(.game-shell) :global(.gk-overlay) {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 20px;
    background: color-mix(in srgb, var(--content-card) 80%, transparent);
    backdrop-filter: blur(3px);
    text-align: center;
  }
  :where(.game-shell) :global(.gk-overlay .kicker) {
    color: var(--focus);
    font: 0.55rem/1.5 var(--font-mono);
    letter-spacing: 0.15em;
  }
  :where(.game-shell) :global(.gk-overlay .title) {
    margin: 0;
    font: 500 1.45rem/1.45 var(--font-display);
  }
  :where(.game-shell) :global(.gk-overlay .detail) {
    margin: 0;
    color: var(--muted);
    font: 0.76rem/1.7 var(--font-display);
  }
  :where(.game-shell) :global(.gk-hints) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
  }
  :where(.game-shell) :global(kbd) {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    min-width: 25px;
    min-height: 25px;
    padding: 3px 6px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    background: var(--surface);
    color: var(--text);
    font: 0.54rem/1 var(--font-mono);
  }
  :where(.game-shell) :global(.gk-status) {
    margin: 0;
    color: var(--muted);
    font: 0.72rem/1.6 var(--font-display);
  }
  :where(.game-shell) :global(.gk-pad) {
    display: grid;
    grid-template-columns: repeat(3, 48px);
    gap: 7px;
    flex: none;
    margin-left: auto;
  }
  :where(.game-shell) :global(.gk-pad button) {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    min-height: 48px;
    padding: 0;
    border: 1px solid var(--line);
    border-bottom-width: 3px;
    border-radius: 10px;
    background: var(--surface);
    color: var(--focus);
    cursor: pointer;
    touch-action: manipulation;
  }
  :where(.game-shell) :global(.gk-pad button:hover) {
    background: var(--soft);
  }
  :where(.game-shell) :global(.gk-pad button:active) {
    border-bottom-width: 1px;
  }
  :where(.game-shell) :global(.gk-pad svg) {
    width: 22px;
    height: 22px;
  }
  :where(.game-shell) :global(.gk-pad .up) {
    grid-column: 2;
  }
  :where(.game-shell) :global(.gk-pad .left) {
    grid-row: 2;
    grid-column: 1;
  }
  :where(.game-shell) :global(.gk-pad .down) {
    grid-row: 2;
    grid-column: 2;
  }
  :where(.game-shell) :global(.gk-pad .right) {
    grid-row: 2;
    grid-column: 3;
  }
  /* Zero-specificity scope so board cells in each page can draw their own focus ring. */
  :where(.game-shell) :global(button:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
  }
  /* Quick taps never wait for or trigger double-tap zoom, and leave no grey tap flash behind. */
  :where(.game-shell) :global(button) {
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }
  :where(.game-shell) :global(.sr-only) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @media (max-width: 600px) {
    .game-shell {
      padding: 14px 16px 24px;
    }
    .shell-main {
      margin-top: 24px;
    }
    .shell-heading {
      margin-bottom: 18px;
    }
    h1 {
      font-size: 2.15rem;
      gap: 4px 12px;
    }
    h1 span {
      font-size: 0.88rem;
    }
    .intro {
      font-size: 0.76rem;
    }
    .field-notes {
      display: grid;
      gap: 7px;
      margin-top: 18px;
    }
    footer {
      margin-top: 28px;
    }
    :where(.game-shell) :global(.gk-bar) {
      padding: 12px 14px;
    }
    :where(.game-shell) :global(.gk-stats) {
      gap: 8px 20px;
    }
    :where(.game-shell) :global(.gk-stat strong) {
      font-size: 1.2rem;
    }
    :where(.game-shell) :global(.gk-stage) {
      padding: 14px 10px;
    }
    :where(.game-shell) :global(.gk-overlay .title) {
      font-size: 1.22rem;
    }
  }
</style>
