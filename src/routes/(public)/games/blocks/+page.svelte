<script lang="ts">
  import { onMount } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import {
    BLOCKS_COLS,
    BLOCKS_ROWS,
    advanceBlocks,
    createBlocks,
    dropDistance,
    hardDropBlocks,
    holdBlocks,
    pieceCells,
    rotateBlocks,
    shapeCells,
    shiftBlocks,
    softDropBlocks,
    startBlocks,
    type BlocksState,
    type PieceType
  } from '$lib/games/blocks';
  import { ignoredKey, loadNumber, revealGame, saveNumber, startLoop } from '$lib/games/kit';

  const BEST_KEY = 'public-game-blocks-best';
  const clearNames = ['', '消除一行', '双消', '三消', '四消！'];
  let game = $state.raw<BlocksState>(createBlocks());
  let paused = $state(false);
  let best = $state(0);
  let mounted = $state(false);
  let flash = $state<{ id: number; text: string; points: number } | null>(null);
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  let repeatTimer: ReturnType<typeof setTimeout> | undefined;
  let cabinet: HTMLElement;
  const active = $derived(pieceCells(game.piece));
  const ghost = $derived.by(() => {
    const distance = dropDistance(game);
    return distance ? active.map((cell) => ({ x: cell.x, y: cell.y + distance })) : [];
  });
  const locked = $derived(
    game.board.flatMap((cell, index) =>
      cell ? [{ type: cell, x: index % BLOCKS_COLS, y: Math.floor(index / BLOCKS_COLS) }] : []
    )
  );
  const upcoming = $derived(game.queue.slice(0, 3));
  const playing = $derived(game.status === 'running' && !paused);

  function preview(type: PieceType) {
    const cells = shapeCells(type, 0);
    const xs = cells.map((cell) => cell.x),
      ys = cells.map((cell) => cell.y);
    const width = Math.max(...xs) - Math.min(...xs) + 1;
    const height = Math.max(...ys) - Math.min(...ys) + 1;
    return {
      cells: cells.map((cell) => ({
        x: cell.x - Math.min(...xs) + (4 - width) / 2,
        y: cell.y - Math.min(...ys) + (2 - height) / 2
      }))
    };
  }
  function update(next: BlocksState) {
    const gained = next.lines - game.lines;
    if (gained > 0) {
      clearTimeout(flashTimer);
      flash = { id: (flash?.id ?? 0) + 1, text: clearNames[gained] ?? `${gained} 行`, points: next.score - game.score };
      flashTimer = setTimeout(() => (flash = null), 900);
    }
    game = next;
    if (game.status === 'over' && game.score > best) {
      best = game.score;
      saveNumber(BEST_KEY, best);
    }
  }
  function act(action: (state: BlocksState) => BlocksState) {
    if (!mounted || !playing) return;
    update(action(game));
  }
  const moveLeft = () => act((state) => shiftBlocks(state, -1));
  const moveRight = () => act((state) => shiftBlocks(state, 1));
  const rotate = () => act((state) => rotateBlocks(state, 1));
  const rotateBack = () => act((state) => rotateBlocks(state, -1));
  const softDrop = () => act((state) => softDropBlocks(state));
  const hardDrop = () => act((state) => hardDropBlocks(state));
  const holdPiece = () => act((state) => holdBlocks(state));

  function primaryAction() {
    if (game.status === 'ready') {
      game = startBlocks(game);
      revealGame(cabinet);
    } else if (game.status === 'over') restart();
    else paused = !paused;
  }
  function restart() {
    game = startBlocks(createBlocks());
    paused = false;
    revealGame(cabinet);
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if ((key === ' ' || key === 'enter') && event.target instanceof HTMLElement && event.target.closest('button,a'))
      return;
    const repeating: Record<string, () => void> = {
      arrowleft: moveLeft,
      a: moveLeft,
      arrowright: moveRight,
      d: moveRight,
      arrowdown: softDrop,
      s: softDrop
    };
    const single: Record<string, () => void> = {
      arrowup: rotate,
      w: rotate,
      x: rotate,
      z: rotateBack,
      q: rotateBack,
      c: holdPiece,
      shift: holdPiece
    };
    if (repeating[key]) {
      event.preventDefault();
      repeating[key]();
    } else if (single[key]) {
      event.preventDefault();
      if (!event.repeat) single[key]();
    } else if (key === ' ') {
      event.preventDefault();
      if (event.repeat) return;
      if (playing) hardDrop();
      else primaryAction();
    } else if (key === 'enter' && !playing) {
      event.preventDefault();
      primaryAction();
    } else if ((key === 'p' || key === 'escape') && game.status === 'running') {
      event.preventDefault();
      paused = !paused;
    }
  }
  function stopRepeat() {
    clearTimeout(repeatTimer);
  }
  /** Touch buttons repeat while held; keyboard activation (click with detail 0) runs once. */
  function repeatOnHold(action: () => void) {
    return {
      onpointerdown: (event: PointerEvent) => {
        event.preventDefault();
        action();
        stopRepeat();
        repeatTimer = setTimeout(function again() {
          action();
          repeatTimer = setTimeout(again, 55);
        }, 190);
      },
      onpointerup: stopRepeat,
      onpointerleave: stopRepeat,
      onpointercancel: stopRepeat,
      onclick: (event: MouseEvent) => {
        if (event.detail === 0) action();
      }
    };
  }
  function pause() {
    if (game.status === 'running') paused = true;
    stopRepeat();
  }

  onMount(() => {
    mounted = true;
    best = loadNumber(BEST_KEY);
    const stop = startLoop((seconds) => {
      if (playing) update(advanceBlocks(game, seconds * 1000));
    });
    return () => {
      mounted = false;
      stop();
      stopRepeat();
      clearTimeout(flashTimer);
    };
  });
</script>

<svelte:window onkeydown={keydown} onblur={pause} />
<svelte:document onvisibilitychange={() => document.hidden && pause()} />
<GameShell
  slug="blocks"
  eyebrow="STACK, CLEAR, REPEAT"
  intro="七种方块轮流落下。转一转、挪一挪，把每一行填满。"
  notes={['一次消除的行越多，得分越高。', '落地后还有半秒可以挪动或旋转。', '按 C 把方块暂存起来，换下一块先用。']}
>
  <section bind:this={cabinet} class="gk-cabinet" aria-label="落块">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">得分 <strong>{game.score}</strong></span>
        <span class="gk-stat">消行 <strong>{game.lines}</strong></span>
        <span class="gk-stat">等级 <strong>{game.level}</strong></span>
        <span class="gk-stat">最高纪录 <strong>{best}</strong></span>
      </div>
      <div class="gk-actions">
        <button class="gk-btn" type="button" disabled={game.status !== 'running'} onclick={() => (paused = !paused)}
          >{paused ? '继续' : '暂停'}</button
        >
        <button class="gk-btn" type="button" onclick={restart}>重新开始</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="layout">
        <div class="well">
          <svg viewBox={`0 0 ${BLOCKS_COLS} ${BLOCKS_ROWS}`} aria-hidden="true">
            <rect class="well-bg" width={BLOCKS_COLS} height={BLOCKS_ROWS} />
            {#each Array.from({ length: BLOCKS_COLS - 1 }, (_, index) => index + 1) as x (x)}<path
                class="grid"
                d={`M${x} 0V${BLOCKS_ROWS}`}
              />{/each}
            {#each Array.from({ length: BLOCKS_ROWS - 1 }, (_, index) => index + 1) as y (y)}<path
                class="grid"
                d={`M0 ${y}H${BLOCKS_COLS}`}
              />{/each}
            {#each locked as cell (`${cell.x}-${cell.y}`)}
              <rect
                class={`cell c-${cell.type}`}
                x={cell.x + 0.05}
                y={cell.y + 0.05}
                width="0.9"
                height="0.9"
                rx="0.14"
              />
              <rect class="shine" x={cell.x + 0.16} y={cell.y + 0.14} width="0.68" height="0.14" rx="0.07" />
            {/each}
            {#if game.status !== 'over'}
              {#each ghost as cell (`g-${cell.x}-${cell.y}`)}
                <rect
                  class={`ghost c-${game.piece.type}`}
                  x={cell.x + 0.1}
                  y={cell.y + 0.1}
                  width="0.8"
                  height="0.8"
                  rx="0.14"
                />
              {/each}
              {#each active as cell (`a-${cell.x}-${cell.y}`)}
                {#if cell.y >= 0}
                  <rect
                    class={`cell c-${game.piece.type}`}
                    x={cell.x + 0.05}
                    y={cell.y + 0.05}
                    width="0.9"
                    height="0.9"
                    rx="0.14"
                  />
                  <rect class="shine" x={cell.x + 0.16} y={cell.y + 0.14} width="0.68" height="0.14" rx="0.07" />
                {/if}
              {/each}
            {/if}
          </svg>
          {#if flash}
            {#key flash.id}
              <span class="flash" aria-hidden="true">{flash.text}<small>+{flash.points}</small></span>
            {/key}
          {/if}
          {#if game.status === 'ready'}
            <GameOverlay kicker="SEVEN SHAPES" title="准备好了吗？" detail="空格或回车开始。">
              <button class="gk-btn primary" type="button" onclick={primaryAction}>开始游戏</button>
            </GameOverlay>
          {:else if paused}
            <GameOverlay kicker="PAUSED" title="方块会等你回来。">
              <button class="gk-btn primary" type="button" onclick={() => (paused = false)}>继续</button>
            </GameOverlay>
          {:else if game.status === 'over'}
            <GameOverlay
              kicker="TOPPED OUT"
              title="堆到顶了。"
              detail={`得分 ${game.score} · 消除 ${game.lines} 行${game.score >= best && game.score > 0 ? ' · 新纪录' : ''}`}
            >
              <button class="gk-btn primary" type="button" onclick={restart}>再来一局</button>
            </GameOverlay>
          {/if}
        </div>
        <div class="side">
          <button
            class="hold-box"
            class:used={game.held}
            type="button"
            disabled={!playing || game.held}
            aria-label={game.hold ? '交换暂存的方块（C）' : '暂存当前方块（C）'}
            onclick={holdPiece}
          >
            <span class="side-label">HOLD</span>
            {#if game.hold}
              <svg class="next first" viewBox="-0.2 -0.2 4.4 2.4" aria-hidden="true">
                {#each preview(game.hold).cells as cell (`${cell.x}-${cell.y}`)}
                  <rect
                    class={`cell c-${game.hold}`}
                    x={cell.x + 0.05}
                    y={cell.y + 0.05}
                    width="0.9"
                    height="0.9"
                    rx="0.16"
                  />
                {/each}
              </svg>
            {:else}
              <span class="hold-empty" aria-hidden="true"><span class="key">C</span><span class="tap">轻触</span></span>
            {/if}
          </button>
          <div class="next-box" role="group" aria-label="接下来的方块">
            <span class="side-label">NEXT</span>
            {#each upcoming as type, index (`${index}-${type}`)}
              <svg class="next" class:first={index === 0} viewBox="-0.2 -0.2 4.4 2.4" aria-hidden="true">
                {#each preview(type).cells as cell (`${cell.x}-${cell.y}`)}
                  <rect
                    class={`cell c-${type}`}
                    x={cell.x + 0.05}
                    y={cell.y + 0.05}
                    width="0.9"
                    height="0.9"
                    rx="0.16"
                  />
                {/each}
              </svg>
            {/each}
          </div>
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>← →</kbd><span>移动</span><kbd>↑</kbd><span>旋转</span><kbd>↓</kbd><span>加速</span><kbd>SPACE</kbd><span
          >落底</span
        ><kbd>C</kbd><span>暂存</span><kbd>P</kbd><span>暂停</span>
      </div>
      <div class="touch" role="group" aria-label="方块控制">
        <button type="button" aria-label="向左移动" {...repeatOnHold(moveLeft)}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" /></svg></button
        >
        <button type="button" aria-label="旋转" onclick={rotate}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4" /></svg></button
        >
        <button type="button" aria-label="向右移动" {...repeatOnHold(moveRight)}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></button
        >
        <button type="button" aria-label="加速下落" {...repeatOnHold(softDrop)}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v13M6 12l6 6 6-6" /></svg></button
        >
        <button type="button" class="drop" aria-label="直接落底" onclick={hardDrop}
          ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg></button
        >
      </div>
    </div>
  </section>
  <p class="sr-only" role="status" aria-live="polite">
    {game.status === 'over' ? `游戏结束，得分 ${game.score}` : paused ? '游戏已暂停' : ''}
  </p>
</GameShell>

<style>
  .layout {
    display: grid;
    grid-template-columns: auto 92px;
    gap: 18px;
    align-items: start;
  }
  .well {
    position: relative;
    /* Keep the whole well on screen: arrow keys and space cannot scroll the page while playing. */
    width: min(300px, calc(100vw - 168px), max(170px, calc((100dvh - 390px) / 2)));
    aspect-ratio: 1 / 2;
    overflow: hidden;
    border-radius: 12px;
    box-shadow: 0 0 0 1px var(--card-line);
  }
  .well svg {
    display: block;
    width: 100%;
    height: 100%;
  }
  .well-bg {
    fill: oklch(23% 0.035 var(--palette-hue));
  }
  .grid {
    stroke: oklch(100% 0 0 / 0.05);
    stroke-width: 0.03;
  }
  .shine {
    fill: #fff;
    opacity: 0.22;
  }
  .c-I {
    fill: oklch(74% 0.12 210);
    stroke: oklch(74% 0.12 210);
  }
  .c-O {
    fill: oklch(84% 0.14 92);
    stroke: oklch(84% 0.14 92);
  }
  .c-T {
    fill: oklch(66% 0.16 305);
    stroke: oklch(66% 0.16 305);
  }
  .c-S {
    fill: oklch(74% 0.15 150);
    stroke: oklch(74% 0.15 150);
  }
  .c-Z {
    fill: oklch(66% 0.18 25);
    stroke: oklch(66% 0.18 25);
  }
  .c-J {
    fill: oklch(62% 0.15 258);
    stroke: oklch(62% 0.15 258);
  }
  .c-L {
    fill: oklch(76% 0.15 62);
    stroke: oklch(76% 0.15 62);
  }
  .cell {
    stroke: none;
  }
  /* After the colour rules: the landing preview is an outline in the piece colour. */
  .ghost {
    fill: none;
    stroke-width: 0.08;
    opacity: 0.7;
  }
  .side {
    display: grid;
    gap: 10px;
  }
  .hold-box,
  .next-box {
    display: grid;
    gap: 10px;
    padding: 12px 10px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--content-card);
  }
  .hold-box {
    justify-items: stretch;
    min-height: 0;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .hold-box:hover:not(:disabled) {
    border-color: var(--focus);
    background: var(--content-card);
  }
  .hold-box:disabled {
    background: var(--content-card);
    cursor: default;
  }
  .hold-box.used svg {
    opacity: 0.35;
  }
  .hold-empty {
    display: grid;
    place-items: center;
    height: 26px;
    border: 1px dashed var(--line);
    border-radius: 7px;
    color: var(--muted);
    font: 0.6rem/1 var(--font-mono);
  }
  .hold-empty .tap {
    display: none;
    font-family: var(--font-display);
  }
  @media (pointer: coarse) {
    .hold-empty .key {
      display: none;
    }
    .hold-empty .tap {
      display: inline;
    }
  }
  .side-label {
    color: var(--focus);
    font: 0.55rem/1.5 var(--font-mono);
    letter-spacing: 0.15em;
  }
  .next {
    width: 100%;
    opacity: 0.6;
  }
  .next.first {
    opacity: 1;
  }
  .flash {
    position: absolute;
    top: 28%;
    left: 50%;
    z-index: 1;
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 14px;
    border-radius: 12px;
    background: oklch(20% 0.03 var(--palette-hue) / 0.72);
    color: #fff6dc;
    font: 600 1.05rem/1.2 var(--font-display);
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(-50%);
    animation: flash-up 0.9s ease-out forwards;
  }
  .flash small {
    color: oklch(85% 0.12 var(--palette-hue));
    font: 600 0.75rem/1 var(--font-accent);
  }
  @keyframes flash-up {
    from {
      opacity: 0;
      transform: translate(-50%, 8px) scale(0.92);
    }
    20% {
      opacity: 1;
      transform: translate(-50%, 0) scale(1);
    }
    75% {
      opacity: 1;
    }
    to {
      opacity: 0;
      transform: translate(-50%, -10px);
    }
  }
  .touch {
    display: flex;
    gap: 8px;
  }
  /* Phones get the on-screen buttons; the keyboard legend is only noise there. */
  @media (hover: none) and (pointer: coarse) {
    .gk-hints {
      display: none;
    }
  }
  .touch button {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    padding: 0;
    border: 1px solid var(--line);
    border-bottom-width: 3px;
    border-radius: 12px;
    background: var(--surface);
    color: var(--focus);
    touch-action: none;
    user-select: none;
  }
  .touch button:active {
    border-bottom-width: 1px;
  }
  .touch .drop {
    background: var(--primary);
    color: var(--on-primary);
    border-color: transparent;
  }
  .touch svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 600px) {
    .layout {
      grid-template-columns: auto 70px;
      gap: 10px;
    }
    .well {
      width: min(300px, calc(100vw - 132px), max(170px, calc((100dvh - 390px) / 2)));
    }
    .hold-box,
    .next-box {
      padding: 10px 7px;
    }
    .touch {
      width: 100%;
      justify-content: space-between;
    }
    .touch button {
      width: min(56px, 17vw);
      height: 54px;
    }
  }
</style>
