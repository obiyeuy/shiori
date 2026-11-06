<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import { bestTicMove, randomTicMove, ticFull, ticTurn, ticWinner, type Mark } from '$lib/games/tic-tac-toe';
  import { ignoredKey, isTally, loadJson, saveJson, type Tally } from '$lib/games/kit';

  const RECORD_KEY = 'public-game-tictactoe-record';
  const modes = {
    easy: { label: '简单', slip: 0.7 },
    normal: { label: '普通', slip: 0.3 },
    perfect: { label: '完美', slip: 0 },
    duo: { label: '双人', slip: 0 }
  };
  type Mode = keyof typeof modes;
  const lineEnds: { [key: string]: [number, number, number, number] } = {
    '0,1,2': [0.3, 0.5, 2.7, 0.5],
    '3,4,5': [0.3, 1.5, 2.7, 1.5],
    '6,7,8': [0.3, 2.5, 2.7, 2.5],
    '0,3,6': [0.5, 0.3, 0.5, 2.7],
    '1,4,7': [1.5, 0.3, 1.5, 2.7],
    '2,5,8': [2.5, 0.3, 2.5, 2.7],
    '0,4,8': [0.35, 0.35, 2.65, 2.65],
    '2,4,6': [2.65, 0.35, 0.35, 2.65]
  };
  let mode = $state<Mode>('normal');
  let board = $state.raw<Mark[]>(Array(9).fill(''));
  let youStart = $state(true);
  let thinking = $state(false);
  let focus = $state(4);
  let record = $state<Tally>({ win: 0, loss: 0, draw: 0 });
  let duoTally = $state({ X: 0, O: 0, draw: 0 });
  let recorded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let grid: HTMLDivElement;
  const duo = $derived(mode === 'duo');
  const you = $derived<'X' | 'O'>(duo || youStart ? 'X' : 'O');
  const result = $derived(ticWinner(board));
  const finished = $derived(!!result.winner || ticFull(board));
  const strike = $derived(result.line.length ? lineEnds[result.line.join(',')] : null);
  const status = $derived(
    result.winner
      ? duo
        ? `${result.winner} 连成一线，获胜！`
        : result.winner === you
          ? '三连！你赢了。'
          : '电脑连成了一线。'
      : finished
        ? '平局，谁也没让谁。'
        : thinking
          ? '电脑正在落子……'
          : duo
            ? `轮到 ${ticTurn(board)}。`
            : `轮到你（${you}）。`
  );

  function finish() {
    if (!finished || recorded) return;
    recorded = true;
    if (duo) {
      const key = result.winner || 'draw';
      duoTally = { ...duoTally, [key]: duoTally[key] + 1 };
      return;
    }
    const key = !result.winner ? 'draw' : result.winner === you ? 'win' : 'loss';
    record = { ...record, [key]: record[key] + 1 };
    saveJson(RECORD_KEY, record);
  }
  function aiTurn() {
    if (duo || finished || ticTurn(board) === you) return;
    thinking = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const move = Math.random() < modes[mode].slip ? randomTicMove(board) : bestTicMove(board);
      const next = board.slice();
      next[move] = ticTurn(board);
      board = next;
      thinking = false;
      finish();
    }, 360);
  }
  function play(index: number) {
    focus = index;
    if (thinking || finished || board[index] || (!duo && ticTurn(board) !== you)) return;
    const next = board.slice();
    next[index] = ticTurn(board);
    board = next;
    finish();
    aiTurn();
  }
  function newGame(nextMode: Mode = mode, alternate = true) {
    clearTimeout(timer);
    thinking = false;
    recorded = false;
    if (nextMode !== mode) youStart = true;
    else if (alternate && !duo) youStart = !youStart;
    mode = nextMode;
    board = Array(9).fill('');
    aiTurn();
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const key = event.key.toLowerCase();
    if (/^[1-9]$/.test(key)) {
      event.preventDefault();
      play(Number(key) - 1);
      return;
    }
    const steps: { [key: string]: number } = { arrowleft: -1, arrowright: 1, arrowup: -3, arrowdown: 3 };
    const step = steps[key];
    if (step === undefined) return;
    event.preventDefault();
    const x = focus % 3;
    if ((step === -1 && x === 0) || (step === 1 && x === 2) || focus + step < 0 || focus + step > 8) return;
    focus += step;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-index="${focus}"]`)?.focus();
  }

  onMount(() => {
    record = loadJson(RECORD_KEY, isTally) ?? record;
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="tic-tac-toe"
  eyebrow="THREE IN A LINE"
  intro="井字格里画圈和叉，先把三个连成一线的一方获胜。"
  notes={[
    '人机模式下，先后手每局轮换。',
    '「完美」难度的电脑不会输，最好的结果是平局。',
    '数字键 1–9 对应从左上到右下的九个格子。'
  ]}
>
  <section class="gk-cabinet" aria-label="井字棋">
    <div class="gk-bar">
      <div class="gk-stats">
        {#if duo}
          <span class="gk-stat">X 胜 <strong>{duoTally.X}</strong></span>
          <span class="gk-stat">平局 <strong>{duoTally.draw}</strong></span>
          <span class="gk-stat">O 胜 <strong>{duoTally.O}</strong></span>
        {:else}
          <span class="gk-stat">你执 <strong>{you}</strong></span>
          <span class="gk-stat">胜 <strong>{record.win}</strong></span>
          <span class="gk-stat">平 <strong>{record.draw}</strong></span>
          <span class="gk-stat">负 <strong>{record.loss}</strong></span>
        {/if}
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="对手">
          {#each Object.entries(modes) as [id, item] (id)}
            <button type="button" aria-pressed={mode === id} onclick={() => newGame(id as Mode, false)}
              >{item.label}</button
            >
          {/each}
        </div>
      </div>
    </div>
    <div class="gk-stage">
      <div class="paper">
        <svg class="lines" viewBox="0 0 3 3" aria-hidden="true">
          <path
            d="M1 0.12C0.98 1 1.03 2 1 2.88M2 0.1c0.02 0.9-0.02 1.9 0.01 2.8M0.12 1C1 0.98 2 1.03 2.88 1M0.1 2c0.9 0.02 1.9-0.02 2.8 0.01"
          />
          {#if strike}<path class="strike" d={`M${strike[0]} ${strike[1]}L${strike[2]} ${strike[3]}`} />{/if}
        </svg>
        <div bind:this={grid} class="cells" role="grid" tabindex="-1" aria-label="井字棋盘">
          {#each [0, 1, 2] as row (row)}
            <div class="row" role="row">
              {#each [0, 1, 2] as col (col)}
                {@const index = row * 3 + col}
                <button
                  type="button"
                  role="gridcell"
                  class="cell"
                  class:win={result.line.includes(index)}
                  data-index={index}
                  tabindex={index === focus ? 0 : -1}
                  aria-label={`第 ${index + 1} 格，${board[index] || '空'}`}
                  onclick={() => play(index)}
                >
                  {#if board[index] === 'X'}
                    <svg viewBox="0 0 10 10" aria-hidden="true" class="mark x"
                      ><path d="M2.2 2.4C4 4.1 5.9 6 7.8 7.7" /><path
                        class="second"
                        d="M7.7 2.2C6 4 4.1 5.9 2.3 7.8"
                      /></svg
                    >
                  {:else if board[index] === 'O'}
                    <svg viewBox="0 0 10 10" aria-hidden="true" class="mark o"
                      ><path
                        d="M5.2 2C3.2 1.9 1.9 3.4 2 5.1 2.1 6.9 3.6 8.1 5.2 8 6.9 7.9 8.1 6.5 8 4.8 7.9 3.2 6.6 2.1 5 2.2"
                      /></svg
                    >
                  {/if}
                </button>
              {/each}
            </div>
          {/each}
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status" aria-live="polite">{status}</p>
      <button class="gk-btn" class:primary={finished} type="button" onclick={() => newGame()}>新的一局</button>
    </div>
  </section>
</GameShell>

<style>
  .paper {
    position: relative;
    width: min(100%, 380px);
    aspect-ratio: 1;
  }
  .lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
  }
  .lines path {
    fill: none;
    stroke: color-mix(in srgb, var(--text) 55%, transparent);
    stroke-width: 0.045;
    stroke-linecap: round;
  }
  .lines .strike {
    --length: 3.5;
    stroke: var(--primary);
    stroke-width: 0.08;
    stroke-dasharray: 3.5;
    animation: draw 0.35s ease-out backwards;
  }
  .cells {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
  }
  .row {
    display: contents;
  }
  .cell {
    display: grid;
    place-items: center;
    min-height: 0;
    padding: 12%;
    border: 0;
    border-radius: 14px;
    background: transparent;
    cursor: pointer;
  }
  .cell:hover {
    background: transparent;
  }
  @media (hover: hover) {
    .cell:hover {
      background: color-mix(in srgb, var(--primary) 6%, transparent);
    }
  }
  .cell:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: -8px;
  }
  .mark {
    width: 100%;
    height: 100%;
    overflow: visible;
  }
  .mark path {
    --length: 20;
    fill: none;
    stroke-width: 0.9;
    stroke-linecap: round;
    stroke-dasharray: 20;
    animation: draw 0.28s ease-out backwards;
  }
  .mark .second {
    animation-delay: 0.12s;
  }
  .x path {
    stroke: color-mix(in oklch, oklch(60% 0.17 25) 80%, var(--text));
  }
  .o path {
    stroke: var(--primary);
  }
  .cell.win .mark path {
    stroke-width: 1.15;
  }
  .gk-status {
    flex: 1;
  }
  /* Strokes are visible by default; the animation only draws them in, so disabled motion still shows marks. */
  @keyframes draw {
    from {
      stroke-dashoffset: var(--length);
    }
  }
</style>
