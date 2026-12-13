<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import {
    createMemory,
    flipCard,
    memoryFaces,
    memoryLevels,
    memoryMismatch,
    settleMemory,
    type MemoryLevel,
    type MemoryState
  } from '$lib/games/memory';
  import { formatClock, ignoredKey, loadNumber, saveNumber } from '$lib/games/kit';

  let level = $state<MemoryLevel>('normal');
  let game = $state.raw<MemoryState>({ cards: [], open: [], moves: 0, matches: 0, status: 'playing' });
  let started = $state(0);
  let now = $state(0);
  let best = $state(0);
  let focus = $state(0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let grid: HTMLDivElement;
  const cols = $derived(memoryLevels[level].cols);
  const pairs = $derived(memoryLevels[level].pairs);
  const seconds = $derived(started ? Math.floor((now - started) / 1000) : 0);
  const bestKey = $derived(`public-game-memory-best-${level}`);

  function deal(nextLevel: MemoryLevel = level) {
    clearTimeout(timer);
    level = nextLevel;
    game = createMemory(memoryLevels[level].pairs);
    started = 0;
    now = 0;
    focus = 0;
    best = loadNumber(bestKey);
  }
  function flip(index: number) {
    focus = index;
    let current = game;
    if (memoryMismatch(current)) {
      clearTimeout(timer);
      current = settleMemory(current);
    }
    const next = flipCard(current, index);
    if (next === current) {
      game = current;
      return;
    }
    if (!started) started = Date.now();
    game = next;
    now = Date.now();
    if (memoryMismatch(game)) timer = setTimeout(() => (game = settleMemory(game)), 850);
    if (game.status === 'won' && (!best || game.moves < best)) {
      best = game.moves;
      saveNumber(bestKey, best);
    }
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const steps: { [key: string]: number } = { arrowleft: -1, arrowright: 1, arrowup: -cols, arrowdown: cols };
    const step = steps[event.key.toLowerCase()];
    if (step === undefined) return;
    event.preventDefault();
    const x = focus % cols;
    if ((step === -1 && x === 0) || (step === 1 && x === cols - 1)) return;
    const next = focus + step;
    if (next < 0 || next >= game.cards.length) return;
    focus = next;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus();
  }

  onMount(() => {
    deal('normal');
    const clock = setInterval(() => {
      if (started && game.status === 'playing') now = Date.now();
    }, 500);
    return () => {
      clearInterval(clock);
      clearTimeout(timer);
    };
  });
</script>

<GameShell
  slug="memory"
  eyebrow="REMEMBER WHERE IT WAS"
  intro="牌面朝下排好。每次翻开两张，一样的字会留在桌上。"
  notes={[
    '翻开两张不一样的牌，它们会自己翻回去。',
    '用的步数越少越好，用时只作参考。',
    '挑战模式有 18 对，需要好记性。'
  ]}
>
  <section class="gk-cabinet" aria-label="记忆翻牌">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">步数 <strong>{game.moves}</strong></span>
        <span class="gk-stat">配对 <strong>{game.matches}<small>/{pairs}</small></strong></span>
        <span class="gk-stat">用时 <strong>{formatClock(seconds)}</strong></span>
        <span class="gk-stat">最少步数 <strong>{best || '--'}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="难度">
          {#each Object.entries(memoryLevels) as [id, item] (id)}
            <button type="button" aria-pressed={level === id} onclick={() => deal(id as MemoryLevel)}
              >{item.label}</button
            >
          {/each}
        </div>
        <button class="gk-btn" type="button" onclick={() => deal()}>重新洗牌</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="table" style={`--cols:${cols};--rows:${Math.ceil((pairs * 2) / cols)}`}>
        <div bind:this={grid} class="cards" role="grid" tabindex="-1" aria-label="记忆翻牌桌面" onkeydown={keydown}>
          {#each Array.from({ length: Math.ceil(game.cards.length / cols) }, (_, row) => row) as row (row)}
            <div class="row" role="row">
              {#each game.cards.slice(row * cols, row * cols + cols) as card, column (row * cols + column)}
                {@const index = row * cols + column}
                {@const up = card.matched || game.open.includes(index)}
                <button
                  type="button"
                  role="gridcell"
                  class="card"
                  class:up
                  class:matched={card.matched}
                  data-index={index}
                  tabindex={index === focus ? 0 : -1}
                  aria-label={up ? `${card.face}${card.matched ? '，已配对' : ''}` : `第 ${index + 1} 张，背面朝上`}
                  style={`--hue-shift:${memoryFaces.indexOf(card.face) * 41}`}
                  onclick={() => flip(index)}
                >
                  <span class="inner" aria-hidden="true">
                    <span class="back"><i></i></span>
                    <span class="front">{card.face}</span>
                  </span>
                </button>
              {/each}
            </div>
          {/each}
        </div>
        {#if game.status === 'won'}
          <GameOverlay
            kicker="ALL PAIRS FOUND"
            title="全部配对！"
            detail={`${game.moves} 步，用时 ${formatClock(seconds)}${game.moves === best ? '，最少步数纪录' : ''}`}
          >
            <button class="gk-btn primary" type="button" onclick={() => deal()}>再来一局</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status">点击翻牌，方向键移动，回车翻开。</p>
    </div>
  </section>
</GameShell>

<style>
  .gk-stat small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  .table {
    position: relative;
    /* Square cards; the table shrinks so every row stays on screen. */
    width: min(100%, 520px, max(280px, calc((100dvh - 390px) * var(--cols) / var(--rows))));
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(var(--cols), 1fr);
    gap: clamp(6px, 1.4vw, 12px);
  }
  .row {
    display: contents;
  }
  .card {
    container-type: inline-size;
    aspect-ratio: 1;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: transparent;
    perspective: 700px;
    cursor: pointer;
  }
  .card:hover {
    background: transparent;
  }
  .card.matched {
    cursor: default;
  }
  .inner {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    transform-style: preserve-3d;
    transition: transform 0.32s ease;
  }
  .card.up .inner {
    transform: rotateY(180deg);
  }
  .back,
  .front {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    border-radius: 12px;
    backface-visibility: hidden;
  }
  .back {
    background:
      radial-gradient(color-mix(in srgb, var(--on-primary) 22%, transparent) 1px, transparent 1.4px) 0 0 / 10px 10px,
      var(--primary);
    box-shadow: 0 3px 0 color-mix(in srgb, var(--focus) 70%, #000);
  }
  .back i {
    width: 34%;
    aspect-ratio: 1;
    border: 2px solid color-mix(in srgb, var(--on-primary) 60%, transparent);
    border-radius: 50%;
  }
  .front {
    transform: rotateY(180deg);
    border: 1px solid var(--card-line);
    background: var(--content-card);
    color: color-mix(in oklch, oklch(56% 0.14 calc(var(--palette-hue) + var(--hue-shift))) 78%, var(--text));
    font: 500 50cqi / 1 var(--font-display);
    box-shadow: 0 3px 0 var(--card-line);
  }
  .card.matched .front {
    background: color-mix(in srgb, var(--primary) 9%, var(--content-card));
  }
  .card:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
  }
  @media (prefers-reduced-motion: reduce) {
    .inner {
      transition: none;
    }
  }
</style>
