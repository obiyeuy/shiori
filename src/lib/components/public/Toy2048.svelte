<script lang="ts">
  import { onMount } from 'svelte';
  import { canMove, moveBoard, type Board, type Direction } from '$lib/games/2048';
  let { standalone = false }: { standalone?: boolean } = $props();
  type SavedGame = { board: Board; score: number; won: boolean };
  const SAVE_KEY = 'public-tool-2048';
  const BEST_KEY = 'public-tool-2048-best';
  let board = $state<Board>(Array(16).fill(0));
  let score = $state(0);
  let best = $state(0);
  let won = $state(false);
  let previous = $state<SavedGame | null>(null);
  let lastSpawn = $state(-1);
  let statusMessage = $state('方向键或滑动棋盘，开始合并。');
  let announcement = $state('新的一局已开始');
  let dialogMode = $state<'win' | 'over' | null>(null);
  let pointerStart = $state<{ x: number; y: number; id: number } | null>(null);
  let boardElement: HTMLDivElement;
  const maxTile = $derived(Math.max(...board));

  function isPowerOfTwo(value: number) {
    return value >= 2 && Number.isInteger(Math.log2(value));
  }
  function isValidBoard(value: unknown): value is Board {
    return (
      Array.isArray(value) &&
      value.length === 16 &&
      value.every((item) => Number.isInteger(item) && item >= 0 && (item === 0 || isPowerOfTwo(item)))
    );
  }
  function canRestore(value: unknown): value is SavedGame {
    const candidate = value as Partial<SavedGame>;
    return Boolean(
      candidate &&
      isValidBoard(candidate.board) &&
      Number.isFinite(candidate.score) &&
      (candidate.score ?? -1) >= 0 &&
      candidate.board.filter(Boolean).length >= 2 &&
      typeof candidate.won === 'boolean'
    );
  }
  function addTile(current: Board) {
    const next = current.slice();
    const empty = next.map((value, index) => (value === 0 ? index : -1)).filter((index) => index >= 0);
    if (!empty.length) return { board: next, index: -1, value: 0 };
    const index = empty[Math.floor(Math.random() * empty.length)];
    const value = Math.random() < 0.9 ? 2 : 4;
    next[index] = value;
    return { board: next, index, value };
  }
  function persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ board, score, won }));
      localStorage.setItem(BEST_KEY, String(best));
    } catch {
      /* local preferences are optional */
    }
  }
  function startNew(announce = true) {
    board = Array(16).fill(0);
    score = 0;
    won = false;
    previous = null;
    lastSpawn = -1;
    dialogMode = null;
    for (let count = 0; count < 2; count += 1) {
      const next = addTile(board);
      board = next.board;
      lastSpawn = next.index;
    }
    statusMessage = '方向键或滑动棋盘，开始合并。';
    if (announce) announcement = '新的一局已开始';
    persist();
    boardElement?.focus({ preventScroll: true });
  }
  function mergeInDirection(direction: Direction) {
    if (dialogMode || !canMove(board)) return;
    const result = moveBoard(board, direction);
    if (!result.changed) {
      statusMessage = '这个方向走不动了，试试其他方向。';
      return;
    }
    previous = { board: board.slice(), score, won };
    board = result.board;
    score += result.gain;
    best = Math.max(best, score);
    const spawned = addTile(board);
    board = spawned.board;
    lastSpawn = spawned.index;
    statusMessage = result.gain > 0 ? `合并成功，加 ${result.gain} 分。` : '每一步都在创造新的可能。';
    announcement = `当前得分 ${score}，最大数字 ${Math.max(...board)}`;
    persist();
    if (!won && board.includes(2048)) {
      won = true;
      persist();
      dialogMode = 'win';
    } else if (!canMove(board)) {
      dialogMode = 'over';
    }
  }
  function undo() {
    if (!previous) return;
    board = previous.board;
    score = previous.score;
    won = previous.won;
    previous = null;
    lastSpawn = -1;
    dialogMode = null;
    statusMessage = '已撤销上一步，换个方向试试。';
    announcement = `已撤销，当前得分 ${score}`;
    persist();
    boardElement?.focus({ preventScroll: true });
  }
  function handleKeydown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const directions: Record<string, Direction> = {
      arrowup: 'up',
      arrowdown: 'down',
      arrowleft: 'left',
      arrowright: 'right',
      w: 'up',
      s: 'down',
      a: 'left',
      d: 'right'
    };
    const direction = directions[event.key.toLowerCase()];
    if (!direction || dialogMode) return;
    if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable="true"]'))
      return;
    event.preventDefault();
    mergeInDirection(direction);
  }
  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
    boardElement.setPointerCapture(event.pointerId);
  }
  function pointerUp(event: PointerEvent) {
    if (!pointerStart || pointerStart.id !== event.pointerId) return;
    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;
    pointerStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    mergeInDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  }
  onMount(() => {
    try {
      best = Math.max(0, Number(localStorage.getItem(BEST_KEY)) || 0);
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      if (canRestore(saved)) {
        board = saved.board;
        score = saved.score;
        won = saved.won;
        best = Math.max(best, score);
        lastSpawn = -1;
        if (!canMove(board)) dialogMode = 'over';
        announcement = `已继续上次的棋局，得分 ${score}`;
        return;
      }
    } catch {
      /* start a fresh game when saved data is unavailable */
    }
    startNew(false);
  });
</script>

<svelte:window onkeydown={handleKeydown} />
<section class="toy-2048" class:standalone aria-labelledby="toy-2048-title">
  <div class="toy-heading">
    <div>
      <span class="toy-kicker">PLAY TOOL · 2048</span>
      <h2 id="toy-2048-title">合而为一，放空一下。</h2>
      <p>方向键或 WASD，手机上直接滑动。把相同数字撞在一起，看看今天能走多远。</p>
    </div>
    <span class="toy-badge" aria-label={`当前最大数字 ${maxTile}`}>{maxTile}</span>
  </div>

  <div class="game-layout">
    <div class="game-copy">
      <div class="goal">
        <span>2048</span>
        <p><strong>一个小目标</strong>合出 2048，也可以继续挑战更大的数字。</p>
      </div>
      <div class="game-actions">
        <button class="restart" type="button" onclick={() => startNew()}>新的一局</button>
        <button class="undo" type="button" disabled={!previous} onclick={undo}>撤销一步</button>
      </div>
      <p class="status" aria-live="polite">{statusMessage}</p>
    </div>

    <div class="board-area">
      <div class="scores" aria-label="游戏得分">
        <div><span>当前得分</span><strong>{score}</strong></div>
        <div><span>最高纪录</span><strong>{best}</strong></div>
      </div>
      <div
        bind:this={boardElement}
        class="board"
        role="grid"
        aria-label="4 行 4 列游戏棋盘"
        tabindex="0"
        onpointerdown={pointerDown}
        onpointerup={pointerUp}
        onpointercancel={() => (pointerStart = null)}
      >
        {#each board as tile, index (`${index}-${tile}-${index === lastSpawn}`)}
          <div
            class="tile"
            class:spawn={index === lastSpawn}
            class:compact={tile >= 128}
            class:tiny={tile >= 1024}
            data-value={tile}
            role="gridcell"
            aria-label={`第 ${Math.floor(index / 4) + 1} 行，第 ${(index % 4) + 1} 列：${tile || '空'}`}
          >
            {tile || ''}
          </div>
        {/each}
      </div>
      <div class="control-deck">
        <div class="control-hint">
          <span>MAKE YOUR MOVE</span>
          <p>键盘，或指尖。</p>
          <small>方向键 / WASD<br />触屏滑动棋盘</small>
        </div>
        <div class="direction-pad" aria-label="方向控制">
          {#each [{ direction: 'up', label: '上', key: 'W', rotation: 0 }, { direction: 'left', label: '左', key: 'A', rotation: -90 }, { direction: 'down', label: '下', key: 'S', rotation: 180 }, { direction: 'right', label: '右', key: 'D', rotation: 90 }] as control}
            <button
              type="button"
              aria-label={`向${control.label}移动`}
              onclick={() => mergeInDirection(control.direction as Direction)}
              ><svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
                style={`transform:rotate(${control.rotation}deg)`}
                aria-hidden="true"><path d="m6 12 6-6 6 6M12 6v13" /></svg
              ><kbd>{control.key}</kbd></button
            >
          {/each}
        </div>
      </div>
    </div>
  </div>
</section>

{#if dialogMode}
  <div class="game-dialog-backdrop" role="presentation">
    <div class="game-dialog" role="dialog" aria-modal="true" aria-labelledby="game-dialog-title">
      <span class="dialog-mark">{dialogMode === 'win' ? '2048' : '↺'}</span>
      <h3 id="game-dialog-title">{dialogMode === 'win' ? '2048，做到了！' : '这一局，也很精彩。'}</h3>
      <p>
        {dialogMode === 'win'
          ? `你已合出 2048，当前得分 ${score}。可以继续探索更大的数字。`
          : `棋盘已经没有可移动的位置。本局得分 ${score}，再来一局吧。`}
      </p>
      <div class="dialog-actions">
        <button class="restart" type="button" onclick={() => (dialogMode === 'win' ? (dialogMode = null) : startNew())}
          >{dialogMode === 'win' ? '继续挑战' : '再来一局'}</button
        >
        {#if dialogMode === 'over' && previous}<button class="undo" type="button" onclick={undo}>撤销最后一步</button
          >{/if}
      </div>
    </div>
  </div>
{/if}
<p class="sr-only" role="status" aria-live="polite">{announcement}</p>

<style>
  .toy-2048.standalone {
    margin: 0;
    padding: 0;
    background: transparent;
    border-radius: 0;
    box-shadow: none;
  }
  .toy-2048 {
    position: relative;
    margin: 0 0 18px;
    padding: 18px;
    background: var(--content-card);
    border-radius: 18px;
    box-shadow: var(--shadow-sm);
  }
  .toy-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 15px;
    border-bottom: 1px solid var(--line);
  }
  .toy-kicker {
    display: block;
    margin-bottom: 6px;
    color: var(--primary);
    font: 600 0.66rem/1.4 var(--font-accent);
    letter-spacing: 0.12em;
  }
  .toy-heading h2 {
    margin: 0;
    font: 700 clamp(1.15rem, 2vw, 1.45rem)/1.35 var(--font-display);
  }
  .toy-heading p {
    max-width: 620px;
    margin: 7px 0 0;
    color: var(--muted);
    font: 0.76rem/1.7 var(--font-display);
  }
  .toy-badge {
    display: grid;
    place-items: center;
    flex: none;
    min-width: 58px;
    height: 58px;
    padding: 0 8px;
    border-radius: 15px;
    background: color-mix(in srgb, var(--primary) 14%, var(--content-card));
    color: var(--focus);
    font: 700 1rem/1 var(--font-accent);
  }
  .game-layout {
    display: grid;
    grid-template-columns: minmax(160px, 0.72fr) minmax(270px, 1.28fr);
    gap: 22px;
    align-items: start;
    padding-top: 16px;
  }
  .game-copy {
    display: grid;
    align-content: start;
    gap: 14px;
    min-width: 0;
  }
  .goal {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: 14px;
    background: color-mix(in srgb, var(--primary) 6%, var(--surface));
  }
  .goal > span {
    display: grid;
    place-items: center;
    flex: none;
    width: 52px;
    height: 52px;
    border-radius: 11px;
    background: var(--primary);
    color: var(--on-primary);
    font: 700 0.86rem/1 var(--font-accent);
  }
  .goal p {
    margin: 0;
    color: var(--muted);
    font: 0.71rem/1.55 var(--font-display);
  }
  .goal strong {
    display: block;
    margin-bottom: 2px;
    color: var(--text);
    font-size: 0.78rem;
  }
  .game-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .game-actions button {
    min-height: 44px;
    padding: 8px 13px;
    font: 600 0.73rem/1 var(--font-display);
  }
  .restart {
    border-color: transparent !important;
    background: var(--primary) !important;
    color: var(--on-primary) !important;
  }
  .restart:hover {
    background: var(--focus) !important;
  }
  .undo {
    border-color: var(--line);
    background: var(--surface);
  }
  .status {
    min-height: 3.4em;
    margin: 0;
    color: var(--muted);
    font: 0.72rem/1.7 var(--font-display);
  }
  .board-area {
    min-width: 0;
  }
  .scores {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 9px;
  }
  .scores > div {
    padding: 8px 11px;
    border-radius: 11px;
    background: var(--soft);
    text-align: center;
  }
  .scores span {
    display: block;
    color: var(--muted);
    font: 500 0.6rem/1.4 var(--font-display);
    letter-spacing: 0.08em;
  }
  .scores strong {
    display: block;
    font: 700 1.25rem/1.35 var(--font-accent);
    font-variant-numeric: tabular-nums;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: clamp(6px, 0.9vw, 9px);
    width: 100%;
    aspect-ratio: 1;
    padding: clamp(7px, 0.9vw, 10px);
    border-radius: 15px;
    background: color-mix(in srgb, var(--primary) 19%, var(--soft-strong));
    touch-action: none;
    user-select: none;
  }
  .tile {
    display: grid;
    place-items: center;
    min-width: 0;
    aspect-ratio: 1;
    border-radius: max(7px, 0.2em);
    background: color-mix(in srgb, var(--content-card) 44%, var(--soft));
    color: var(--muted);
    font: 700 clamp(1.05rem, 3.7vw, 1.8rem)/1 var(--font-accent);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.045em;
  }
  .tile[data-value='2'] {
    background: color-mix(in srgb, var(--primary) 5%, var(--content-card));
    color: var(--text);
  }
  .tile[data-value='4'] {
    background: color-mix(in srgb, var(--primary) 10%, var(--content-card));
    color: var(--text);
  }
  .tile[data-value='8'] {
    background: color-mix(in srgb, var(--primary) 19%, var(--content-card));
    color: var(--text);
  }
  .tile[data-value='16'] {
    background: color-mix(in srgb, var(--primary) 28%, var(--content-card));
    color: var(--text);
  }
  .tile[data-value='32'] {
    background: color-mix(in srgb, var(--primary) 39%, var(--content-card));
    color: var(--text);
  }
  .tile[data-value='64'],
  .tile[data-value='128'],
  .tile[data-value='256'],
  .tile[data-value='512'],
  .tile[data-value='1024'],
  .tile[data-value='2048'] {
    background: var(--primary);
    color: var(--on-primary);
  }
  .tile[data-value='1024'],
  .tile[data-value='2048'] {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--on-primary) 42%, transparent);
  }
  .tile.compact {
    font-size: clamp(0.88rem, 2.7vw, 1.35rem);
  }
  .tile.tiny {
    font-size: clamp(0.68rem, 2.05vw, 1.02rem);
  }
  .tile.spawn {
    animation: tile-in 0.18s ease-out;
  }
  .board:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 4px;
  }
  .control-deck {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-top: 18px;
    padding: 18px 20px;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: color-mix(in srgb, var(--content-card) 75%, transparent);
  }
  .control-hint > span {
    color: var(--focus);
    font: 0.52rem/1.5 var(--font-mono);
    letter-spacing: 0.12em;
  }
  .control-hint p {
    margin: 6px 0;
    font: 0.95rem/1.5 var(--font-display);
  }
  .control-hint small {
    color: var(--muted);
    font: 0.65rem/1.7 var(--font-display);
  }
  .direction-pad {
    display: grid;
    grid-template-columns: repeat(3, 48px);
    gap: 7px;
    flex: none;
  }
  .direction-pad button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    width: 48px;
    height: 48px;
    min-height: 48px;
    padding: 5px 3px;
    border: 1px solid var(--line);
    border-bottom-width: 3px;
    border-radius: 10px;
    background: var(--surface);
    color: var(--focus);
    box-shadow: 0 2px 0 color-mix(in srgb, var(--text) 5%, transparent);
    cursor: pointer;
    transition:
      background 0.15s,
      box-shadow 0.15s;
  }
  .direction-pad button:hover {
    background: var(--soft);
  }
  .direction-pad button:active {
    border-bottom-width: 1px;
    box-shadow: inset 0 2px 4px color-mix(in srgb, var(--text) 10%, transparent);
  }
  .direction-pad button:focus-visible {
    outline: 3px solid var(--focus);
    outline-offset: 3px;
  }
  .direction-pad svg {
    width: 22px;
    height: 22px;
    flex: none;
  }
  .direction-pad kbd {
    align-self: flex-end;
    font: 0.48rem/1 var(--font-mono);
    color: var(--muted);
    padding-bottom: 1px;
  }
  .direction-pad button:first-child {
    grid-column: 2;
  }
  .direction-pad button:nth-child(2) {
    grid-row: 2;
    grid-column: 1;
  }
  .direction-pad button:nth-child(3) {
    grid-row: 2;
    grid-column: 2;
  }
  .direction-pad button:nth-child(4) {
    grid-row: 2;
    grid-column: 3;
  }
  .game-dialog-backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: 18px;
    background: color-mix(in srgb, var(--text) 32%, transparent);
    backdrop-filter: blur(5px);
  }
  .game-dialog {
    width: min(360px, 100%);
    padding: 26px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--surface-raised);
    box-shadow: var(--shadow-md);
    text-align: center;
  }
  .dialog-mark {
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    margin: 0 auto 12px;
    border-radius: 15px;
    background: var(--primary);
    color: var(--on-primary);
    font: 700 1rem/1 var(--font-accent);
  }
  .game-dialog h3 {
    margin: 0;
    font-size: 1.2rem;
  }
  .game-dialog p {
    margin: 9px 0 18px;
    color: var(--muted);
    font: 0.76rem/1.75 var(--font-display);
  }
  .dialog-actions {
    display: grid;
    gap: 8px;
  }
  .dialog-actions button {
    width: 100%;
    min-height: 44px;
    font: 600 0.76rem/1 var(--font-display);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @keyframes tile-in {
    from {
      opacity: 0.4;
      transform: scale(0.72);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  @media (max-width: 650px) {
    .toy-2048 {
      padding: 15px;
    }
    .toy-heading {
      gap: 10px;
    }
    .toy-badge {
      min-width: 50px;
      height: 50px;
      border-radius: 13px;
      font-size: 0.86rem;
    }
    .game-layout {
      grid-template-columns: 1fr;
      gap: 13px;
    }
    .game-copy {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
    }
    .goal {
      display: none;
    }
    .game-actions {
      grid-column: 1;
      grid-row: 1;
    }
    .status {
      grid-column: 1/-1;
      min-height: 0;
    }
    .board-area {
      width: 100%;
      max-width: 440px;
      margin-inline: auto;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .tile.spawn {
      animation: none;
    }
  }
</style>
