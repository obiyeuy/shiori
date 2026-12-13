<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameTally from '$lib/components/public/games/GameTally.svelte';
  import {
    bestReversiMove,
    countDiscs,
    createReversi,
    emptyCells,
    legalMoves,
    playReversi,
    type ReversiState
  } from '$lib/games/reversi';
  import { ignoredKey, isTally, loadJson, saveJson, type Tally } from '$lib/games/kit';

  const RECORD_KEY = 'public-game-reversi-record';
  /** `endgame`: with this many empty squares or fewer, the computer reads the game to the end. */
  const levels = {
    easy: { label: '简单', depth: 1, endgame: 0 },
    normal: { label: '普通', depth: 3, endgame: 8 },
    hard: { label: '困难', depth: 6, endgame: 12 }
  };
  type Level = keyof typeof levels;
  /** The computer's reply always takes about this long, however fast the search is. */
  const REPLY_MS = 450;
  /** The search stops deepening after this long, so slow phones still answer in time. */
  const SEARCH_MS = 400;
  let level = $state<Level>('normal');
  let game = $state.raw<ReversiState>(createReversi());
  /** Positions before each of your moves, for undo. */
  let history = $state.raw<ReversiState[]>([]);
  let showHints = $state(true);
  let thinking = $state(false);
  let focus = $state(19);
  let record = $state<Tally>({ win: 0, loss: 0, draw: 0 });
  let recorded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let board: HTMLDivElement;
  const counts = $derived(countDiscs(game.board));
  const moves = $derived(new Set(game.turn === 1 && !game.over ? legalMoves(game.board, 1) : []));
  const message = $derived.by(() => {
    if (game.over) {
      if (counts.black === counts.white) return `平局，${counts.black} 比 ${counts.white}。`;
      return counts.black > counts.white
        ? `你赢了，${counts.black} 比 ${counts.white}！`
        : `电脑赢了，${counts.white} 比 ${counts.black}。`;
    }
    if (thinking) return game.passed === 1 ? '你无子可下，电脑继续……' : '电脑正在思考……';
    if (game.passed === 2) return '电脑无子可下，继续轮到你。';
    return '轮到你（黑棋）落子。';
  });

  function finish() {
    if (!game.over || recorded) return;
    recorded = true;
    const key = counts.black > counts.white ? 'win' : counts.black < counts.white ? 'loss' : 'draw';
    record = { ...record, [key]: record[key] + 1 };
    saveJson(RECORD_KEY, record);
  }
  function aiTurn() {
    if (game.over || game.turn !== 2) return;
    thinking = true;
    clearTimeout(timer);
    // Let the board show your move first, then search, then reply at a steady pace.
    timer = setTimeout(() => {
      const start = performance.now();
      const { depth, endgame } = levels[level];
      const empty = emptyCells(game.board);
      const move = bestReversiMove(game.board, 2, empty <= endgame ? empty : depth, Math.random, SEARCH_MS);
      timer = setTimeout(
        () => {
          if (move >= 0) game = playReversi(game, move);
          thinking = false;
          finish();
          aiTurn();
        },
        Math.max(0, REPLY_MS - 40 - (performance.now() - start))
      );
    }, 40);
  }
  function play(index: number) {
    focus = index;
    if (thinking || game.over || game.turn !== 1 || !moves.has(index)) return;
    history = [...history, game];
    game = playReversi(game, index);
    finish();
    aiTurn();
  }
  /** Takes back your last move and the computer's replies to it. */
  function undo() {
    const previous = history.at(-1);
    if (!previous || thinking) return;
    history = history.slice(0, -1);
    game = previous;
  }
  function newGame(nextLevel: Level = level) {
    clearTimeout(timer);
    thinking = false;
    recorded = false;
    level = nextLevel;
    history = [];
    game = createReversi();
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const steps: { [key: string]: number } = { arrowleft: -1, arrowright: 1, arrowup: -8, arrowdown: 8 };
    const step = steps[event.key.toLowerCase()];
    if (step === undefined) return;
    event.preventDefault();
    const x = focus % 8;
    if ((step === -1 && x === 0) || (step === 1 && x === 7) || focus + step < 0 || focus + step > 63) return;
    focus += step;
    await tick();
    board?.querySelector<HTMLButtonElement>(`[data-index="${focus}"]`)?.focus();
  }
  function label(index: number) {
    const disc = game.board[index];
    const place = `${'ABCDEFGH'[index % 8]}${Math.floor(index / 8) + 1}`;
    return disc ? `${place}，${disc === 1 ? '黑棋' : '白棋'}` : `${place}，${moves.has(index) ? '可以落子' : '空'}`;
  }

  onMount(() => {
    record = loadJson(RECORD_KEY, isTally) ?? record;
    return () => clearTimeout(timer);
  });
</script>

<GameShell
  slug="reversi"
  eyebrow="FLIP THE BOARD"
  intro="落子时夹住对方的棋子，它们就会翻成你的颜色。"
  notes={['你执黑先行，小圆点是可以落子的位置。', '角落一旦占下就不会被翻转。', '没有地方可下时会自动跳过回合。']}
>
  <section class="gk-cabinet" aria-label="黑白棋">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">你 · 黑 <strong><i class="mini black"></i>{counts.black}</strong></span>
        <span class="gk-stat">电脑 · 白 <strong><i class="mini white"></i>{counts.white}</strong></span>
        <GameTally tally={record} />
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="电脑难度">
          {#each Object.entries(levels) as [id, item] (id)}
            <button type="button" aria-pressed={level === id} onclick={() => newGame(id as Level)}>{item.label}</button>
          {/each}
        </div>
        <button class="gk-btn" type="button" aria-pressed={showHints} onclick={() => (showHints = !showHints)}
          >落子提示</button
        >
        <button class="gk-btn" type="button" disabled={!history.length || thinking} onclick={undo}>悔棋</button>
      </div>
    </div>
    <div class="gk-stage">
      <div bind:this={board} class="board" role="grid" tabindex="-1" aria-label="八乘八黑白棋盘" onkeydown={keydown}>
        {#each Array.from({ length: 8 }, (_, row) => row) as row (row)}
          <div class="row" role="row">
            {#each Array.from({ length: 8 }, (_, col) => row * 8 + col) as index (index)}
              {@const disc = game.board[index]}
              <button
                type="button"
                role="gridcell"
                class="square"
                class:playable={moves.has(index) && !thinking}
                data-index={index}
                tabindex={index === focus ? 0 : -1}
                aria-label={label(index)}
                onclick={() => play(index)}
              >
                {#if disc}
                  {#key `${index}-${disc}`}
                    <span
                      class="disc"
                      class:black={disc === 1}
                      class:white={disc === 2}
                      class:last={index === game.last}
                    ></span>
                  {/key}
                {:else if showHints && moves.has(index) && !thinking}
                  <span class="hint"></span>
                {/if}
              </button>
            {/each}
          </div>
        {/each}
      </div>
    </div>
    <div class="gk-bar">
      <p class="gk-status" aria-live="polite">{message}</p>
      <button class="gk-btn" class:primary={game.over} type="button" onclick={() => newGame()}>新的一局</button>
    </div>
  </section>
</GameShell>

<style>
  .gk-stat strong {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .mini {
    width: 14px;
    height: 14px;
    border-radius: 50%;
  }
  .mini.black {
    background: #1d1d24;
  }
  .mini.white {
    background: #f6f3ea;
    box-shadow: inset 0 0 0 1px #cfc9bb;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 3px;
    width: min(100%, 520px, max(300px, calc(100dvh - 380px)));
    aspect-ratio: 1;
    padding: 10px;
    border-radius: 14px;
    background: #23574a;
    box-shadow:
      inset 0 0 0 1px rgb(255 255 255 / 0.08),
      0 10px 24px rgb(20 50 40 / 0.18);
  }
  .row {
    display: contents;
  }
  .square {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: #2f7262;
    cursor: default;
  }
  .square:hover {
    background: #2f7262;
  }
  .square.playable {
    cursor: pointer;
  }
  @media (hover: hover) {
    .square.playable:hover {
      background: #3a8371;
    }
  }
  .square:focus-visible {
    outline: 2px solid #f3e7b4;
    outline-offset: -2px;
  }
  .disc {
    width: 80%;
    height: 80%;
    border-radius: 50%;
  }
  .disc.black {
    background: radial-gradient(circle at 34% 30%, #5d5c66, #141419 64%);
    box-shadow: 0 2px 3px rgb(0 0 0 / 0.4);
  }
  .disc.white {
    background: radial-gradient(circle at 34% 30%, #ffffff, #d9d4c6 72%);
    box-shadow: 0 2px 3px rgb(0 0 0 / 0.3);
  }
  .disc.last {
    outline: 2px solid #f3cf6b;
    outline-offset: 2px;
  }
  .hint {
    width: 22%;
    height: 22%;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.4);
  }
  .gk-status {
    flex: 1;
  }
  @media (prefers-reduced-motion: no-preference) {
    .disc {
      animation: flip 0.32s ease-out;
    }
  }
  @keyframes flip {
    from {
      transform: scaleX(0.08);
    }
  }
  @media (max-width: 600px) {
    .board {
      gap: 2px;
      padding: 6px;
    }
  }
</style>
