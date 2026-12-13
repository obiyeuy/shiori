<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import GamePad from '$lib/components/public/games/GamePad.svelte';
  import { createSnake, snakeInterval, startSnake, stepSnake, turnSnake } from '$lib/games/snake';
  import {
    ignoredKey,
    keyDirections,
    loadNumber,
    revealGame,
    saveNumber,
    startLoop,
    swipeDirection,
    type Direction
  } from '$lib/games/kit';

  let wrap = $state(false);
  let game = $state.raw(createSnake());
  let paused = $state(false);
  let best = $state(0);
  let mounted = $state(false);
  let pointer: { x: number; y: number; id: number } | null = null;
  let cabinet: HTMLElement;
  const bestKey = $derived(wrap ? 'public-game-snake-best-wrap' : 'public-game-snake-best');
  const score = $derived(game.eaten * 10);
  const head = $derived(game.snake[0]);
  const path = $derived(
    game.snake
      .map((cell, index) => {
        const previous = game.snake[index - 1];
        const jump = !previous || Math.abs(previous.x - cell.x) + Math.abs(previous.y - cell.y) > 1;
        return `${jump ? 'M' : 'L'}${cell.x + 0.5} ${cell.y + 0.5}`;
      })
      .join(' ')
  );
  const eyes = $derived(
    {
      up: [
        [-0.17, -0.12],
        [0.17, -0.12]
      ],
      down: [
        [-0.17, 0.12],
        [0.17, 0.12]
      ],
      left: [
        [-0.12, -0.17],
        [-0.12, 0.17]
      ],
      right: [
        [0.12, -0.17],
        [0.12, 0.17]
      ]
    }[game.direction]
  );

  function reset(nextWrap = wrap) {
    wrap = nextWrap;
    game = createSnake({ wrap });
    paused = false;
    best = loadNumber(bestKey);
  }
  function finish() {
    if (score > best) {
      best = score;
      saveNumber(bestKey, best);
    }
  }
  function primaryAction() {
    if (game.status === 'over' || game.status === 'won') reset();
    else if (game.status === 'ready') {
      game = startSnake(game);
      revealGame(cabinet);
    } else paused = !paused;
  }
  function turn(direction: Direction) {
    if (!mounted || game.status === 'over' || game.status === 'won') return;
    paused = false;
    const starting = game.status === 'ready';
    game = turnSnake(game, direction);
    if (starting && game.status === 'running') revealGame(cabinet);
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    const direction = keyDirections[key];
    if (direction) {
      event.preventDefault();
      turn(direction);
    } else if (key === ' ' || key === 'enter') {
      if (event.target instanceof HTMLElement && event.target.closest('button,a')) return;
      event.preventDefault();
      primaryAction();
    } else if ((key === 'p' || key === 'escape') && game.status === 'running') {
      event.preventDefault();
      paused = !paused;
    }
  }
  function pause() {
    if (game.status === 'running') paused = true;
  }
  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary) return;
    pointer = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function pointerUp(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const direction = swipeDirection(event.clientX - pointer.x, event.clientY - pointer.y);
    pointer = null;
    if (direction) turn(direction);
  }

  onMount(() => {
    mounted = true;
    best = loadNumber(bestKey);
    let elapsed = 0;
    const stop = startLoop((seconds) => {
      if (paused || game.status !== 'running') {
        elapsed = 0;
        return;
      }
      elapsed += seconds * 1000;
      while (elapsed >= snakeInterval(game.eaten) && game.status === 'running') {
        elapsed -= snakeInterval(game.eaten);
        game = stepSnake(game);
      }
      if (game.status === 'over' || game.status === 'won') finish();
    });
    return () => {
      mounted = false;
      stop();
    };
  });
</script>

<svelte:window onkeydown={keydown} onblur={pause} />
<svelte:document onvisibilitychange={() => document.hidden && pause()} />
<GameShell
  slug="snake"
  eyebrow="ONE MORE BITE"
  intro="经典的一条蛇、一颗果子。吃得越多，跑得越快。"
  notes={[
    '方向键、WASD 或在棋盘上滑动转向。',
    '每吃一颗果子加 10 分，速度也会慢慢变快。',
    '穿墙模式下，从一边出去会从另一边回来。'
  ]}
>
  <section bind:this={cabinet} class="gk-cabinet" aria-label="贪吃蛇">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">得分 <strong>{score}</strong></span>
        <span class="gk-stat">长度 <strong>{game.snake.length}</strong></span>
        <span class="gk-stat">最高纪录 <strong>{best}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="边界模式">
          <button type="button" aria-pressed={!wrap} onclick={() => reset(false)}>有墙</button>
          <button type="button" aria-pressed={wrap} onclick={() => reset(true)}>穿墙</button>
        </div>
        <button class="gk-btn" type="button" disabled={game.status !== 'running'} onclick={() => (paused = !paused)}
          >{paused ? '继续' : '暂停'}</button
        >
      </div>
    </div>
    <div class="gk-stage">
      <div
        class="board"
        role="presentation"
        onpointerdown={pointerDown}
        onpointerup={pointerUp}
        onpointercancel={() => (pointer = null)}
      >
        <svg viewBox={`0 0 ${game.cols} ${game.rows}`} aria-hidden="true" class:dead={game.status === 'over'}>
          <defs>
            <pattern id="snake-checker" width="2" height="2" patternUnits="userSpaceOnUse">
              <rect class="checker" width="1" height="1" /><rect class="checker" x="1" y="1" width="1" height="1" />
            </pattern>
          </defs>
          <rect class="field" width={game.cols} height={game.rows} />
          <rect width={game.cols} height={game.rows} fill="url(#snake-checker)" />
          {#if game.food}
            <g class="food" transform={`translate(${game.food.x + 0.5} ${game.food.y + 0.5})`}>
              <circle r="0.33" cy="0.05" />
              <path class="leaf" d="M0.02 -0.26c0.06-0.18 0.22-0.24 0.34-0.2-0.06 0.16-0.2 0.24-0.34 0.2Z" />
              <circle class="shine" r="0.07" cx="-0.12" cy="-0.06" />
            </g>
          {/if}
          <path class="body" d={path} />
          <g class="head" transform={`translate(${head.x + 0.5} ${head.y + 0.5})`}>
            <circle r="0.44" />
            {#each eyes as [x, y] (`${x}-${y}`)}<circle class="eye" cx={x} cy={y} r="0.1" /><circle
                class="pupil"
                cx={x * 1.15}
                cy={y * 1.15}
                r="0.05"
              />{/each}
          </g>
        </svg>
        {#if game.status === 'ready'}
          <GameOverlay kicker="READY WHEN YOU ARE" title="按任意方向键出发" detail="手机上可以直接在棋盘上滑动。">
            <button class="gk-btn primary" type="button" onclick={primaryAction}>开始游戏</button>
          </GameOverlay>
        {:else if paused}
          <GameOverlay kicker="TAKE A BREATH" title="歇一会儿，再出发。">
            <button class="gk-btn primary" type="button" onclick={() => (paused = false)}>继续</button>
          </GameOverlay>
        {:else if game.status === 'over'}
          <GameOverlay
            kicker="GAME OVER"
            title="撞到了，再来一局？"
            detail={`本局 ${score} 分，长度 ${game.snake.length}${score >= best && score > 0 ? '，新纪录！' : ''}`}
          >
            <button class="gk-btn primary" type="button" onclick={() => reset()}>再来一局</button>
          </GameOverlay>
        {:else if game.status === 'won'}
          <GameOverlay kicker="PERFECT" title="整块棋盘都被你填满了！" detail={`本局 ${score} 分`}>
            <button class="gk-btn primary" type="button" onclick={() => reset()}>再来一局</button>
          </GameOverlay>
        {/if}
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd><span>或 WASD 转向</span><span aria-hidden="true">·</span><kbd
          >P</kbd
        ><span>暂停</span>
      </div>
      <GamePad onpress={turn} />
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">
    {game.status === 'over'
      ? `游戏结束，得分 ${score}`
      : paused
        ? '游戏已暂停'
        : game.status === 'ready'
          ? '准备开始'
          : ''}
  </p>
</GameShell>

<style>
  .board {
    position: relative;
    /* Fits the viewport height too, because arrow keys cannot scroll the page during play. */
    width: min(100%, 580px, max(260px, calc((100dvh - 360px) * 17 / 15)));
    aspect-ratio: 17 / 15;
    overflow: hidden;
    border-radius: 14px;
    touch-action: none;
    user-select: none;
    box-shadow: 0 0 0 1px var(--card-line);
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .field {
    fill: color-mix(in srgb, var(--primary) 7%, var(--content-card));
  }
  .checker {
    fill: color-mix(in srgb, var(--primary) 5%, transparent);
  }
  .body {
    fill: none;
    stroke: var(--primary);
    stroke-width: 0.72;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .head circle:first-child {
    fill: var(--focus);
  }
  .eye {
    fill: #fffdf6;
  }
  .pupil {
    fill: #1f1d2b;
  }
  .food circle:first-child {
    fill: #e25c4b;
  }
  .leaf {
    fill: #5d9c59;
  }
  .shine {
    fill: #fff3ea;
    opacity: 0.8;
  }
  .dead .body,
  .dead .head circle:first-child {
    stroke: var(--muted);
    fill: var(--muted);
  }
  .dead .body {
    fill: none;
  }
</style>
