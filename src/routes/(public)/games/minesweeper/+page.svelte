<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import {
    createMines,
    flagsLeft,
    mineLevels,
    openCell,
    toggleFlag,
    type MineLevel,
    type MineState
  } from '$lib/games/minesweeper';
  import { formatClock, ignoredKey, loadNumber, saveNumber } from '$lib/games/kit';

  let level = $state<MineLevel>('easy');
  let game = $state.raw<MineState>(createMines(9, 9, 10));
  let flagMode = $state(false);
  let started = $state(0);
  let now = $state(0);
  let best = $state(0);
  let focus = $state(0);
  let press: { index: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** The cell a touch long-press just flagged; the click that follows the press is skipped. */
  let longPressed = -1;
  let grid: HTMLDivElement;
  const bestKey = $derived(`public-game-minesweeper-best-${level}`);
  const seconds = $derived(started ? Math.floor((now - started) / 1000) : 0);
  const finished = $derived(game.status === 'won' || game.status === 'lost');

  function newGame(nextLevel: MineLevel = level) {
    level = nextLevel;
    const { cols, rows, mines } = mineLevels[level];
    const portrait = level === 'hard' && window.matchMedia('(max-width: 700px)').matches;
    game = portrait ? createMines(rows, cols, mines) : createMines(cols, rows, mines);
    started = 0;
    now = 0;
    focus = 0;
    best = loadNumber(bestKey);
  }
  function settle(next: MineState) {
    const wasReady = game.status === 'ready';
    game = next;
    if (wasReady && game.status !== 'ready') {
      started = Date.now();
      now = started;
    }
    if (game.status === 'won' || game.status === 'lost') {
      now = Date.now();
      if (game.status === 'won') {
        const time = Math.max(1, Math.floor((now - started) / 1000));
        if (!best || time < best) {
          best = time;
          saveNumber(bestKey, best);
        }
      }
    }
  }
  function reveal(index: number) {
    if (finished) return;
    settle(flagMode && !game.cells[index].open ? toggleFlag(game, index) : openCell(game, index));
  }
  function flag(index: number) {
    if (!finished) settle(toggleFlag(game, index));
  }
  function cellClick(index: number) {
    focus = index;
    if (longPressed === index) {
      longPressed = -1;
      return;
    }
    reveal(index);
  }
  function longPress(index: number) {
    press = null;
    longPressed = index;
    flag(index);
    try {
      navigator.vibrate?.(12);
    } catch {
      /* haptics are optional */
    }
  }
  function pointerDown(event: PointerEvent, index: number) {
    longPressed = -1;
    if (event.pointerType !== 'touch') return;
    cancelPress();
    press = { index, x: event.clientX, y: event.clientY, timer: setTimeout(() => longPress(index), 380) };
  }
  /** Right click flags. On touch screens the browser's own long-press menu must not flag a second time. */
  function contextMenu(event: MouseEvent, index: number) {
    event.preventDefault();
    if (longPressed === index) return;
    if (press?.index === index) {
      cancelPress();
      longPress(index);
      return;
    }
    flag(index);
  }
  function pointerMove(event: PointerEvent) {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancelPress();
  }
  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  async function moveFocus(index: number) {
    focus = index;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-index="${index}"]`)?.focus();
  }
  function gridKeydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const { cols, rows } = game;
    const x = focus % cols,
      y = Math.floor(focus / cols);
    const moves: Record<string, [number, number]> = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1]
    };
    const key = event.key.toLowerCase();
    if (moves[key]) {
      event.preventDefault();
      const [dx, dy] = moves[key];
      moveFocus(Math.min(rows - 1, Math.max(0, y + dy)) * cols + Math.min(cols - 1, Math.max(0, x + dx)));
    } else if (key === 'f') {
      event.preventDefault();
      flag(focus);
    }
  }
  function cellLabel(index: number) {
    const cell = game.cells[index];
    const place = `第 ${Math.floor(index / game.cols) + 1} 行第 ${(index % game.cols) + 1} 列`;
    if (cell.flag && !cell.open) return `${place}，已插旗`;
    if (!cell.open) return `${place}，未翻开`;
    if (cell.mine) return `${place}，地雷`;
    return `${place}，${cell.adjacent ? `周围 ${cell.adjacent} 颗雷` : '空白'}`;
  }

  onMount(() => {
    newGame('easy');
    const clock = setInterval(() => {
      if (game.status === 'playing') now = Date.now();
    }, 250);
    return () => {
      clearInterval(clock);
      cancelPress();
    };
  });
</script>

<GameShell
  slug="minesweeper"
  eyebrow="READ THE NUMBERS"
  intro="每个数字都在告诉你，周围八格里藏着几颗雷。"
  notes={[
    '第一次点击和它周围永远不会有雷。',
    '右键、长按或切到插旗模式来标记地雷。',
    '点击已满足旗数的数字，可以一次翻开周围。'
  ]}
>
  <section class="gk-cabinet" aria-label="扫雷">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">剩余地雷 <strong>{flagsLeft(game)}</strong></span>
        <span class="gk-stat">用时 <strong>{formatClock(seconds)}</strong></span>
        <span class="gk-stat">最快 <strong>{best ? formatClock(best) : '--:--'}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="难度">
          {#each Object.entries(mineLevels) as [id, item] (id)}
            <button type="button" aria-pressed={level === id} onclick={() => newGame(id as MineLevel)}
              >{item.label}</button
            >
          {/each}
        </div>
        <button class="gk-btn" type="button" aria-pressed={flagMode} onclick={() => (flagMode = !flagMode)}
          ><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"
            ><path d="M6 21V4M6 4h11l-3 4 3 4H6" /></svg
          >插旗模式</button
        >
      </div>
    </div>
    <div class="gk-stage">
      {#if finished}
        <div class="result" class:lost={game.status === 'lost'}>
          <p>
            {game.status === 'won'
              ? `全部排除！用时 ${formatClock(seconds)}${best === Math.max(1, seconds) ? '，最快纪录' : ''}`
              : '踩到雷了，下次会更顺利。'}
          </p>
          <button class="gk-btn primary" type="button" onclick={() => newGame()}>再来一局</button>
        </div>
      {/if}
      {#if game.cols > 9}<p class="scroll-hint">棋盘比屏幕宽，可以左右滑动查看。</p>{/if}
      <div class="wrap">
        <div
          bind:this={grid}
          class="grid"
          role="grid"
          tabindex="-1"
          aria-label={`${game.rows} 行 ${game.cols} 列扫雷棋盘`}
          style={`--cols:${game.cols}`}
          onkeydown={gridKeydown}
          onpointermove={pointerMove}
          onpointerup={cancelPress}
          onpointercancel={cancelPress}
        >
          {#each Array.from({ length: game.rows }, (_, row) => row) as row (row)}
            <div class="row" role="row">
              {#each Array.from({ length: game.cols }, (_, col) => row * game.cols + col) as index (index)}
                {@const cell = game.cells[index]}
                <button
                  type="button"
                  role="gridcell"
                  class="cell"
                  class:open={cell.open}
                  class:boom={index === game.exploded}
                  class:wrong={game.status === 'lost' && cell.flag && !cell.mine}
                  data-index={index}
                  data-n={cell.open && !cell.mine ? cell.adjacent : undefined}
                  tabindex={index === focus ? 0 : -1}
                  aria-label={cellLabel(index)}
                  onclick={() => cellClick(index)}
                  oncontextmenu={(event) => contextMenu(event, index)}
                  onpointerdown={(event) => pointerDown(event, index)}
                  >{#if cell.open && cell.mine}<svg viewBox="0 0 24 24" aria-hidden="true"
                      ><circle cx="12" cy="12" r="5.5" /><path
                        d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"
                      /><circle class="glint" cx="10" cy="10" r="1.4" /></svg
                    >{:else if cell.flag}<svg class="flag" viewBox="0 0 24 24" aria-hidden="true"
                      ><path class="pole" d="M7 20V4" /><path class="cloth" d="M7.5 4.5h10l-3 3.5 3 3.5h-10Z" /></svg
                    >{:else if cell.open && cell.adjacent}{cell.adjacent}{/if}</button
                >
              {/each}
            </div>
          {/each}
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status">
        {game.status === 'ready'
          ? '随便点一个格子开始。'
          : flagMode
            ? '插旗模式：点击格子标记或取消旗子。'
            : '左键翻开 · 右键或长按插旗 · 方向键移动，F 插旗。'}
      </p>
      <button class="gk-btn" type="button" onclick={() => newGame()}>新的一局</button>
    </div>
  </section>
</GameShell>

<style>
  .result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    max-width: 620px;
    margin-bottom: 14px;
    padding: 10px 12px 10px 16px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--success) 14%, var(--content-card));
  }
  .result.lost {
    background: color-mix(in srgb, var(--error) 12%, var(--content-card));
  }
  .result p {
    margin: 0;
    font: 0.82rem/1.6 var(--font-display);
  }
  .scroll-hint {
    display: none;
    margin: 0 0 10px;
    color: var(--muted);
    font: 0.7rem/1.5 var(--font-display);
  }
  /* Only phones need it: there a medium or hard board is wider than the screen. */
  @media (max-width: 600px) {
    .scroll-hint {
      display: block;
    }
  }
  .wrap {
    justify-self: stretch;
    width: 100%;
    container-type: inline-size;
    /* Cells never shrink below a usable touch size; a wide board scrolls sideways instead. */
    overflow-x: auto;
    overscroll-behavior-x: contain;
  }
  .grid {
    --min-cell: 24px;
    --cell: clamp(var(--min-cell), calc((100cqi - (var(--cols) - 1) * 2px) / var(--cols)), 34px);
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--cell));
    gap: 2px;
    width: max-content;
    margin-inline: auto;
    user-select: none;
    -webkit-touch-callout: none;
  }
  @media (pointer: coarse) {
    .grid {
      --min-cell: 28px;
    }
  }
  .row {
    display: contents;
  }
  .cell {
    display: grid;
    place-items: center;
    width: var(--cell);
    height: var(--cell);
    min-height: 0;
    padding: 0;
    border: 0;
    border-bottom: 3px solid color-mix(in srgb, var(--primary) 62%, var(--content-card));
    border-radius: max(3px, calc(var(--cell) * 0.16));
    background:
      linear-gradient(color-mix(in srgb, #fff 22%, transparent), transparent 55%),
      color-mix(in srgb, var(--primary) 38%, var(--content-card));
    color: var(--text);
    font: 600 calc(var(--cell) * 0.52) / 1 var(--font-accent);
    cursor: pointer;
    touch-action: manipulation;
  }
  @media (hover: hover) {
    .cell:hover:not(.open) {
      background: color-mix(in srgb, var(--primary) 48%, var(--content-card));
    }
  }
  /* Opened cells sit flat and light, clearly apart from the raised closed tiles. */
  .cell.open {
    border-bottom: 0;
    background: var(--content-card);
    box-shadow: inset 0 0 0 1px var(--card-line);
    cursor: default;
  }
  .cell.boom {
    background: color-mix(in srgb, var(--error) 55%, var(--content-card));
  }
  .cell.wrong {
    background: color-mix(in srgb, var(--error) 18%, var(--content-card));
  }
  .cell svg {
    width: 80%;
    height: 80%;
  }
  .cell svg circle,
  .cell svg path {
    fill: var(--text);
    stroke: var(--text);
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .cell svg .glint {
    fill: var(--canvas);
    stroke: none;
  }
  .flag .pole {
    fill: none;
    stroke: var(--text);
  }
  .flag .cloth {
    fill: var(--error);
    stroke: var(--error);
    stroke-linejoin: round;
  }
  .cell[data-n='1'] {
    color: color-mix(in oklch, oklch(58% 0.16 255) 78%, var(--text));
  }
  .cell[data-n='2'] {
    color: color-mix(in oklch, oklch(58% 0.14 150) 78%, var(--text));
  }
  .cell[data-n='3'] {
    color: color-mix(in oklch, oklch(58% 0.18 25) 78%, var(--text));
  }
  .cell[data-n='4'] {
    color: color-mix(in oklch, oklch(50% 0.16 290) 78%, var(--text));
  }
  .cell[data-n='5'] {
    color: color-mix(in oklch, oklch(50% 0.15 45) 78%, var(--text));
  }
  .cell[data-n='6'] {
    color: color-mix(in oklch, oklch(56% 0.1 200) 78%, var(--text));
  }
  .cell[data-n='7'],
  .cell[data-n='8'] {
    color: var(--muted);
  }
  .cell:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .gk-status {
    flex: 1;
    min-width: 200px;
  }
</style>
