<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameTally from '$lib/components/public/games/GameTally.svelte';
  import {
    FOUR_COLS,
    FOUR_ROWS,
    bestFourColumn,
    createFour,
    dropDisc,
    landingRow,
    type FourState
  } from '$lib/games/connect-four';
  import { ignoredKey, isTally, loadJson, saveJson, type Tally } from '$lib/games/kit';

  const RECORD_KEY = 'public-game-connect-four-record';
  const modes = {
    easy: { label: '简单', depth: 2 },
    normal: { label: '普通', depth: 4 },
    hard: { label: '困难', depth: 6 },
    duo: { label: '双人', depth: 0 }
  };
  type Mode = keyof typeof modes;
  let mode = $state<Mode>('normal');
  let game = $state.raw<FourState>(createFour());
  /** Positions before each of your drops (every drop in two-player mode), for undo. */
  let history = $state.raw<FourState[]>([]);
  let column = $state(3);
  let thinking = $state(false);
  let record = $state<Tally>({ win: 0, loss: 0, draw: 0 });
  let recorded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let board: HTMLDivElement;
  const duo = $derived(mode === 'duo');
  const finished = $derived(game.winner !== 0 || game.draw);
  const winning = $derived(new Set(game.line));
  const names = $derived(duo ? ['', '红方', '黄方'] : ['', '你', '电脑']);
  const status = $derived(
    game.winner
      ? duo
        ? `${names[game.winner]}连成四子，获胜！`
        : game.winner === 1
          ? '四子连线，你赢了！'
          : '电脑连成了四子。'
      : game.draw
        ? '棋盘满了，平局。'
        : thinking
          ? '电脑正在思考……'
          : duo
            ? `轮到${names[game.turn]}落子。`
            : '轮到你落子。'
  );

  function finish() {
    if (!finished || recorded || duo) return;
    recorded = true;
    const key = game.winner === 1 ? 'win' : game.winner === 2 ? 'loss' : 'draw';
    record = { ...record, [key]: record[key] + 1 };
    saveJson(RECORD_KEY, record);
  }
  function aiTurn() {
    if (duo || finished || game.turn !== 2) return;
    thinking = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const open = Array.from({ length: FOUR_COLS }, (_, index) => index).filter(
        (index) => landingRow(game.board, index) >= 0
      );
      const sloppy = mode === 'easy' && Math.random() < 0.3;
      const choice = sloppy ? open[Math.floor(Math.random() * open.length)] : bestFourColumn(game, modes[mode].depth);
      game = dropDisc(game, choice);
      thinking = false;
      finish();
    }, 380);
  }
  function drop(index: number) {
    column = index;
    if (thinking || finished || (!duo && game.turn !== 1)) return;
    const next = dropDisc(game, index);
    if (next === game) return;
    history = [...history, game];
    game = next;
    finish();
    aiTurn();
  }
  /** Takes back your last drop and the computer's reply; a finished game still counts once. */
  function undo() {
    const previous = history.at(-1);
    if (!previous || thinking) return;
    history = history.slice(0, -1);
    game = previous;
  }
  function newGame(nextMode: Mode = mode) {
    clearTimeout(timer);
    thinking = false;
    recorded = false;
    mode = nextMode;
    history = [];
    game = createFour();
  }
  async function focusColumn(index: number) {
    column = Math.max(0, Math.min(FOUR_COLS - 1, index));
    await tick();
    board?.querySelector<HTMLButtonElement>(`[data-column="${column}"]`)?.focus();
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'a') {
      event.preventDefault();
      focusColumn(column - 1);
    } else if (key === 'arrowright' || key === 'd') {
      event.preventDefault();
      focusColumn(column + 1);
    } else if (key === 'arrowdown' || key === 's') {
      event.preventDefault();
      drop(column);
    } else if (/^[1-7]$/.test(key)) {
      event.preventDefault();
      drop(Number(key) - 1);
    }
  }

  onMount(() => {
    record = loadJson(RECORD_KEY, isTally) ?? record;
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="connect-four"
  eyebrow="DROP, STACK, CONNECT"
  intro="把棋子投进一列，它会落到最底下。先连成四个的一方获胜。"
  notes={['横、竖、斜都算连线。', '中间的列最有用，抢占它会更主动。', '双人模式下两人轮流在同一台设备上落子。']}
>
  <section class="gk-cabinet" aria-label="四子棋">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">{names[1]} <strong><i class="mini one"></i>红</strong></span>
        <span class="gk-stat">{names[2]} <strong><i class="mini two"></i>黄</strong></span>
        {#if !duo}<GameTally tally={record} />{/if}
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="对手">
          {#each Object.entries(modes) as [id, item] (id)}
            <button type="button" aria-pressed={mode === id} onclick={() => newGame(id as Mode)}>{item.label}</button>
          {/each}
        </div>
        <button class="gk-btn" type="button" disabled={!history.length || thinking} onclick={undo}>悔棋</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="frame">
        <div class="indicator" aria-hidden="true">
          {#each Array.from({ length: FOUR_COLS }, (_, index) => index) as index (index)}
            <span class:show={index === column && !finished && !thinking} class={`disc p${game.turn}`}></span>
          {/each}
        </div>
        <div bind:this={board} class="board" role="group" aria-label="七列六行四子棋盘">
          {#each Array.from({ length: FOUR_COLS }, (_, index) => index) as index (index)}
            <button
              type="button"
              class="column"
              class:active={index === column}
              data-column={index}
              tabindex={index === column ? 0 : -1}
              disabled={finished || thinking || landingRow(game.board, index) < 0}
              aria-label={`第 ${index + 1} 列${landingRow(game.board, index) < 0 ? '，已满' : ''}`}
              onclick={() => drop(index)}
              onpointerenter={() => (column = index)}
            >
              {#each Array.from({ length: FOUR_ROWS }, (_, row) => row) as row (row)}
                {@const cell = row * FOUR_COLS + index}
                <span class="slot"
                  >{#if game.board[cell]}<span
                      class={`disc p${game.board[cell]}`}
                      class:win={winning.has(cell)}
                      style={`--fall:${row + 1}`}
                    ></span>{/if}</span
                >
              {/each}
            </button>
          {/each}
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status" aria-live="polite">{status}</p>
      <div class="gk-actions">
        <span class="gk-hints"><kbd>← →</kbd><span>选列</span><kbd>↓</kbd><span>落子</span></span>
        <button class="gk-btn" class:primary={finished} type="button" onclick={() => newGame()}>新的一局</button>
      </div>
    </div>
  </section>
</GameShell>

<style>
  .gk-stat strong {
    display: flex;
    align-items: center;
    gap: 7px;
    font-family: var(--font-display);
  }
  .mini {
    width: 14px;
    height: 14px;
    border-radius: 50%;
  }
  .one,
  .p1 {
    background: radial-gradient(circle at 35% 30%, #ff9b86, #e0533f 62%);
  }
  .two,
  .p2 {
    background: radial-gradient(circle at 35% 30%, #ffe9a3, #f2b630 62%);
  }
  .frame {
    width: min(100%, 520px);
  }
  .indicator {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    padding: 0 10px 6px;
  }
  .indicator .disc {
    justify-self: center;
    width: 62%;
    aspect-ratio: 1;
    opacity: 0;
    transition: opacity 0.15s;
  }
  .indicator .disc.show {
    opacity: 0.9;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 4px;
    padding: 10px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--primary) 86%, #1d2a5a);
    box-shadow:
      inset 0 -4px 0 color-mix(in srgb, #000 18%, transparent),
      0 12px 26px color-mix(in srgb, var(--primary) 22%, transparent);
  }
  .column {
    display: grid;
    gap: 4px;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    cursor: pointer;
  }
  .column:hover {
    background: transparent;
  }
  .column.active:not(:disabled) {
    background: color-mix(in srgb, #fff 10%, transparent);
  }
  .column:disabled {
    background: transparent;
    cursor: default;
    opacity: 1;
  }
  .column:focus-visible {
    outline: 3px solid #fff3c4;
    outline-offset: 1px;
  }
  .slot {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    border-radius: 50%;
    background: var(--canvas);
    box-shadow: inset 0 3px 4px color-mix(in srgb, #000 22%, transparent);
    overflow: hidden;
  }
  .slot .disc {
    width: 88%;
    height: 88%;
    border-radius: 50%;
  }
  .disc {
    border-radius: 50%;
  }
  .disc.win {
    box-shadow:
      inset 0 0 0 3px #fff,
      inset 0 0 0 6px color-mix(in srgb, #000 15%, transparent);
  }
  .gk-status {
    flex: 1;
  }
  @media (prefers-reduced-motion: no-preference) {
    .slot .disc {
      animation: fall calc(0.14s + var(--fall) * 0.03s) cubic-bezier(0.4, 0, 1, 1);
    }
  }
  @keyframes fall {
    from {
      transform: translateY(-115%);
    }
  }
  @media (max-width: 600px) {
    .board {
      gap: 3px;
      padding: 7px;
    }
    .column {
      gap: 3px;
    }
    .gk-hints {
      display: none;
    }
  }
</style>
