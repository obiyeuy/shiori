<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import GamePad from '$lib/components/public/games/GamePad.svelte';
  import { createSliding, slideDirection, slideTile, type SlidingState } from '$lib/games/sliding';
  import {
    formatClock,
    ignoredKey,
    keyDirections,
    loadNumber,
    saveNumber,
    swipeDirection,
    type Direction
  } from '$lib/games/kit';

  let game = $state.raw<SlidingState>({
    size: 4,
    tiles: [...Array.from({ length: 15 }, (_, i) => i + 1), 0],
    moves: 0,
    status: 'playing'
  });
  let started = $state(0);
  let now = $state(0);
  let best = $state(0);
  let pointer: { x: number; y: number; id: number } | null = null;
  let swiped = false;
  const bestKey = $derived(`public-game-sliding-best-${game.size}`);
  const seconds = $derived(started ? Math.floor((now - started) / 1000) : 0);
  const pieces = $derived(
    game.tiles
      .map((value, index) => ({
        value,
        x: index % game.size,
        y: Math.floor(index / game.size),
        home: value === index + 1
      }))
      .filter((tile) => tile.value)
      .sort((a, b) => a.value - b.value)
  );

  function shuffle(size = game.size) {
    game = createSliding(size);
    started = 0;
    now = 0;
    best = loadNumber(bestKey);
  }
  function apply(next: SlidingState) {
    if (next === game) return;
    if (!started) started = Date.now();
    game = next;
    now = Date.now();
    if (game.status === 'won' && (!best || game.moves < best)) {
      best = game.moves;
      saveNumber(bestKey, best);
    }
  }
  const slide = (direction: Direction) => apply(slideDirection(game, direction));
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const direction = keyDirections[event.key.toLowerCase()];
    if (!direction) return;
    event.preventDefault();
    slide(direction);
  }
  function pointerDown(event: PointerEvent) {
    swiped = false;
    if (event.isPrimary) pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function pointerUp(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const direction = swipeDirection(event.clientX - pointer.x, event.clientY - pointer.y, 28);
    pointer = null;
    swiped = !!direction;
    if (direction) slide(direction);
  }
  function tileClick(index: number) {
    // A swipe that ends on the tile it started from would otherwise also count as a click.
    if (swiped) swiped = false;
    else apply(slideTile(game, index));
  }

  onMount(() => {
    shuffle(4);
    const clock = setInterval(() => {
      if (started && game.status === 'playing') now = Date.now();
    }, 500);
    return () => clearInterval(clock);
  });
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="sliding"
  eyebrow="ONE EMPTY SQUARE"
  intro="把打乱的数字重新排好：从左到右、从上到下，空位留在右下角。"
  notes={[
    '点击和空位同一行或同一列的方块，整排会一起滑动。',
    '方向键会把空位旁边的方块推进空位。',
    '每个打乱的盘面都保证有解。'
  ]}
>
  <section class="gk-cabinet" aria-label="数字华容道">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">步数 <strong>{game.moves}</strong></span>
        <span class="gk-stat">用时 <strong>{formatClock(seconds)}</strong></span>
        <span class="gk-stat">最少步数 <strong>{best || '--'}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="尺寸">
          {#each [3, 4, 5] as size (size)}
            <button type="button" aria-pressed={game.size === size} onclick={() => shuffle(size)}>{size}×{size}</button>
          {/each}
        </div>
        <button class="gk-btn" type="button" onclick={() => shuffle()}>重新打乱</button>
      </div>
    </div>
    <div class="gk-stage">
      <div
        class="board"
        role="group"
        aria-label={`${game.size} 乘 ${game.size} 数字华容道`}
        style={`--size:${game.size}`}
        onpointerdown={pointerDown}
        onpointerup={pointerUp}
        onpointercancel={() => (pointer = null)}
      >
        {#each pieces as tile (tile.value)}
          <button
            type="button"
            class="tile"
            class:home={tile.home}
            style={`--x:${tile.x};--y:${tile.y}`}
            aria-label={`数字 ${tile.value}，第 ${tile.y + 1} 行第 ${tile.x + 1} 列`}
            onclick={() => tileClick(tile.y * game.size + tile.x)}><span>{tile.value}</span></button
          >
        {/each}
        {#if game.status === 'won'}
          <GameOverlay
            kicker="ALL IN ORDER"
            title="排好了！"
            detail={`${game.moves} 步，用时 ${formatClock(seconds)}${game.moves === best ? '，最少步数纪录' : ''}`}
          >
            <button class="gk-btn primary" type="button" onclick={() => shuffle()}>再来一盘</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd><span>把方块推进空位，也可以滑动棋盘</span>
      </div>
      <GamePad onpress={slide} label="推动方块" />
    </div>
  </section>
</GameShell>

<style>
  .board {
    position: relative;
    width: min(100%, 440px);
    aspect-ratio: 1;
    padding: 8px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--primary) 16%, var(--soft-strong));
    touch-action: none;
    user-select: none;
    overflow: hidden;
  }
  .tile {
    position: absolute;
    top: 8px;
    left: 8px;
    width: calc((100% - 16px) / var(--size));
    height: calc((100% - 16px) / var(--size));
    min-height: 0;
    padding: 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    transform: translate(calc(var(--x) * 100%), calc(var(--y) * 100%));
    transition: transform 0.12s ease-out;
    cursor: pointer;
  }
  .tile:hover {
    background: transparent;
  }
  .tile span {
    display: grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border-radius: 10px;
    background: var(--content-card);
    box-shadow: 0 3px 0 color-mix(in srgb, var(--primary) 26%, transparent);
    color: var(--text);
    font: 600 calc(150px / var(--size)) / 1 var(--font-accent);
  }
  .tile.home span {
    background: color-mix(in srgb, var(--primary) 16%, var(--content-card));
    color: var(--focus);
  }
  .tile:focus-visible {
    outline: none;
  }
  .tile:focus-visible span {
    outline: 3px solid var(--focus);
    outline-offset: -3px;
  }
  @media (max-width: 600px) {
    .tile span {
      font-size: calc(110px / var(--size));
    }
  }
</style>
