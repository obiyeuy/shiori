<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameTally from '$lib/components/public/games/GameTally.svelte';
  import {
    bestGomokuMove,
    createGomoku,
    placeStone,
    undoMoves,
    type GomokuLevel,
    type GomokuState
  } from '$lib/games/gomoku';
  import { ignoredKey, isTally, loadJson, saveJson, type Tally } from '$lib/games/kit';

  const RECORD_KEY = 'public-game-gomoku-record';
  const SIZE = 15;
  const stars = [48, 56, 112, 168, 176];
  const opponents = { easy: '简单', normal: '普通', duo: '双人' };
  type Opponent = keyof typeof opponents;
  const sideName = (stone: number) => (stone === 1 ? '黑方' : '白方');
  let game = $state.raw<GomokuState>(createGomoku(SIZE));
  let opponent = $state<Opponent>('normal');
  let you = $state<1 | 2>(1);
  let thinking = $state(false);
  let focus = $state(112);
  /** On touch screens the first tap only marks a point; a second tap on it places the stone. */
  let pending = $state(-1);
  let touchInput = false;
  let record = $state<Tally>({ win: 0, loss: 0, draw: 0 });
  let recorded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let board: HTMLDivElement;
  const duo = $derived(opponent === 'duo');
  /** The computer's colour, or 0 when two people share the board. */
  const ai = $derived(duo ? 0 : you === 1 ? 2 : 1);
  const finished = $derived(game.winner !== 0 || game.draw);
  const lastMove = $derived(game.moves.at(-1) ?? -1);
  const winning = $derived(new Set(game.line));
  /** How many moves stay after an undo, or -1 when there is nothing to take back. */
  const undoTarget = $derived.by(() => {
    if (thinking || !game.moves.length) return -1;
    if (duo) return game.moves.length - 1;
    const lastByAi = game.board[lastMove] === ai;
    const target = game.moves.length - (lastByAi ? 2 : 1);
    return target >= (you === 2 ? 1 : 0) ? target : -1;
  });
  const status = $derived.by(() => {
    if (game.winner) {
      if (duo) return `${sideName(game.winner)}五子连珠，获胜！`;
      return game.winner === you ? '五子连珠，你赢了！' : '电脑连成了五子，再来一局吧。';
    }
    if (game.draw) return '棋盘下满了，平局。';
    if (thinking) return '电脑正在思考……';
    if (pending >= 0) return '再点一次同一位置确认落子，点别处可以换位置。';
    return duo ? `轮到${sideName(game.turn)}落子。` : '轮到你落子。';
  });

  function finish() {
    if (!finished || recorded || duo) return;
    recorded = true;
    if (game.winner === you) record = { ...record, win: record.win + 1 };
    else if (game.winner) record = { ...record, loss: record.loss + 1 };
    else record = { ...record, draw: record.draw + 1 };
    saveJson(RECORD_KEY, record);
  }
  function aiTurn() {
    if (duo || finished || game.turn !== ai) return;
    thinking = true;
    clearTimeout(timer);
    timer = setTimeout(() => {
      game = placeStone(game, bestGomokuMove(game, Math.random, opponent as GomokuLevel));
      thinking = false;
      finish();
    }, 260);
  }
  function play(index: number, event: MouseEvent) {
    focus = index;
    if (thinking || finished || (!duo && game.turn !== you) || game.board[index]) return;
    // Points are small on a phone, so a tap first previews the stone. Keyboard and mouse place at once.
    if (touchInput && event.detail > 0 && pending !== index) {
      pending = index;
      return;
    }
    pending = -1;
    game = placeStone(game, index);
    finish();
    aiTurn();
  }
  function newGame(side: 1 | 2 = you, next: Opponent = opponent) {
    clearTimeout(timer);
    thinking = false;
    you = side;
    opponent = next;
    recorded = false;
    pending = -1;
    game = createGomoku(SIZE);
    focus = 112;
    aiTurn();
  }
  /** Undo never changes the record: a finished game counts once, as it first ended. */
  function undo() {
    if (undoTarget < 0) return;
    pending = -1;
    game = undoMoves(game, game.moves.length - undoTarget);
  }
  async function keydown(event: KeyboardEvent) {
    if (ignoredKey(event)) return;
    const moves: { [key: string]: number } = { arrowleft: -1, arrowright: 1, arrowup: -SIZE, arrowdown: SIZE };
    const step = moves[event.key.toLowerCase()];
    if (step === undefined) return;
    event.preventDefault();
    const x = focus % SIZE;
    if ((step === -1 && x === 0) || (step === 1 && x === SIZE - 1)) return;
    const next = focus + step;
    if (next < 0 || next >= SIZE * SIZE) return;
    focus = next;
    await tick();
    board?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus();
  }
  function label(index: number) {
    const stone = game.board[index];
    const place = `第 ${Math.floor(index / SIZE) + 1} 行第 ${(index % SIZE) + 1} 列`;
    return stone ? `${place}，${stone === 1 ? '黑子' : '白子'}` : `${place}，空`;
  }

  onMount(() => {
    record = loadJson(RECORD_KEY, isTally) ?? record;
    return () => clearTimeout(timer);
  });
</script>

<GameShell
  slug="gomoku"
  eyebrow="FIVE IN A ROW"
  intro="黑白两色，十五路棋盘。先把五颗棋子连成一线的一方获胜。"
  notes={[
    '黑棋先行。和电脑下时可以选择执黑或执白。',
    '「普通」电脑会进攻，也会堵你的活三和冲四。',
    '双人模式下两人轮流在同一块棋盘上落子。'
  ]}
>
  <section class="gk-cabinet" aria-label="五子棋">
    <div class="gk-bar">
      <div class="gk-stats">
        {#if duo}
          <span class="gk-stat">轮到 <strong class="side">{game.turn === 1 ? '黑' : '白'}</strong></span>
        {:else}
          <span class="gk-stat">你执 <strong class="side">{you === 1 ? '黑' : '白'}</strong></span>
        {/if}
        <span class="gk-stat">手数 <strong>{game.moves.length}</strong></span>
        {#if !duo}<GameTally tally={record} draws={false} />{/if}
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="对手">
          {#each Object.entries(opponents) as [id, name] (id)}
            <button type="button" aria-pressed={opponent === id} onclick={() => newGame(you, id as Opponent)}
              >{name}</button
            >
          {/each}
        </div>
        {#if !duo}
          <div class="gk-segment" role="group" aria-label="先后手">
            <button type="button" aria-pressed={you === 1} onclick={() => newGame(1)}>执黑</button>
            <button type="button" aria-pressed={you === 2} onclick={() => newGame(2)}>执白</button>
          </div>
        {/if}
        <button class="gk-btn" type="button" disabled={undoTarget < 0} onclick={undo}>悔棋</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="goban">
        <svg viewBox="-0.5 -0.5 15 15" aria-hidden="true">
          <rect class="wood" x="-0.5" y="-0.5" width="15" height="15" />
          {#each Array.from({ length: SIZE }, (_, line) => line) as line (line)}
            <path class="line" d={`M0 ${line}H14M${line} 0V14`} />
          {/each}
          {#each stars as index (index)}<circle
              class="star"
              cx={index % SIZE}
              cy={Math.floor(index / SIZE)}
              r="0.12"
            />{/each}
        </svg>
        <div
          bind:this={board}
          class="points"
          class:white-turn={game.turn === 2}
          role="grid"
          tabindex="-1"
          aria-label="十五路五子棋棋盘"
          onkeydown={keydown}
          onpointerdown={(event) => (touchInput = event.pointerType === 'touch' || event.pointerType === 'pen')}
        >
          {#each Array.from({ length: SIZE }, (_, row) => row) as row (row)}
            <div class="row" role="row">
              {#each Array.from({ length: SIZE }, (_, col) => row * SIZE + col) as index (index)}
                <button
                  type="button"
                  role="gridcell"
                  class="point"
                  class:empty={!game.board[index]}
                  data-index={index}
                  tabindex={index === focus ? 0 : -1}
                  aria-label={label(index)}
                  onclick={(event) => play(index, event)}
                  >{#if game.board[index]}<span
                      class="stone"
                      class:black={game.board[index] === 1}
                      class:white={game.board[index] === 2}
                      class:last={index === lastMove}
                      class:win={winning.has(index)}
                    ></span>{:else if index === pending}<span
                      class="stone preview"
                      class:black={game.turn === 1}
                      class:white={game.turn === 2}
                    ></span>{/if}</button
                >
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
  .side {
    font-family: var(--font-display);
  }
  .goban {
    position: relative;
    width: min(100%, 560px, max(300px, calc(100dvh - 380px)));
    aspect-ratio: 1;
    border-radius: 10px;
    overflow: hidden;
    box-shadow:
      0 0 0 1px color-mix(in srgb, #7a5a2e 40%, transparent),
      0 10px 24px color-mix(in srgb, #5b4020 18%, transparent);
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .wood {
    fill: #e4c38c;
  }
  .line {
    stroke: #8b6a3c;
    stroke-width: 0.04;
  }
  .star {
    fill: #7a5a2e;
  }
  .points {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: repeat(15, 1fr);
    grid-template-rows: repeat(15, 1fr);
  }
  .row {
    display: contents;
  }
  .point {
    position: relative;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
  }
  .point:hover {
    background: transparent;
  }
  @media (hover: hover) {
    .point.empty:hover::before {
      content: '';
      position: absolute;
      inset: 12%;
      border-radius: 50%;
      background: #1b1b22;
      opacity: 0.28;
    }
    .white-turn .point.empty:hover::before {
      background: #fff;
      opacity: 0.6;
    }
  }
  .point:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .stone {
    position: absolute;
    inset: 7%;
    border-radius: 50%;
  }
  .stone.black {
    background: radial-gradient(circle at 34% 30%, #6c6b74, #17161d 62%);
    box-shadow: 0 2px 3px rgb(0 0 0 / 0.35);
  }
  .stone.white {
    background: radial-gradient(circle at 34% 30%, #ffffff, #dad6cc 72%);
    /* A thin edge keeps white stones distinct on the light wood. */
    box-shadow:
      inset 0 0 0 1px rgb(90 70 40 / 0.22),
      0 2px 3px rgb(0 0 0 / 0.25);
  }
  .stone.last::after {
    content: '';
    position: absolute;
    inset: 38%;
    border-radius: 50%;
    background: #e0533f;
  }
  .stone.win {
    box-shadow:
      0 0 0 2px var(--content-card),
      0 0 0 4px var(--primary);
  }
  .stone.preview {
    opacity: 0.6;
    box-shadow: 0 0 0 2px var(--primary);
  }
  .gk-status {
    flex: 1;
  }
  @media (prefers-reduced-motion: no-preference) {
    .stone {
      animation: place 0.16s ease-out;
    }
  }
  @keyframes place {
    from {
      transform: scale(0.7);
      opacity: 0.4;
    }
  }
</style>
