<script lang="ts">
  import { onMount, tick } from 'svelte';
  import GameShell from '$lib/components/public/games/GameShell.svelte';
  import GameOverlay from '$lib/components/public/games/GameOverlay.svelte';
  import {
    generateSudoku,
    peers,
    sudokuConflicts,
    sudokuLevels,
    sudokuSolved,
    toggleNote,
    writeDigit,
    type SudokuLevel
  } from '$lib/games/sudoku';
  import { formatClock, ignoredKey, loadJson, loadNumber, saveJson, saveNumber } from '$lib/games/kit';

  type Save = {
    level: SudokuLevel;
    puzzle: number[];
    solution: number[];
    values: number[];
    notes: number[];
    elapsed: number;
    hints: number;
  };
  const SAVE_KEY = 'public-game-sudoku-save';
  const empty = () => Array(81).fill(0);
  let level = $state<SudokuLevel>('easy');
  let puzzle = $state.raw<number[]>(empty());
  let solution = $state.raw<number[]>(empty());
  let values = $state.raw<number[]>(empty());
  let notes = $state.raw<number[]>(empty());
  let history = $state.raw<{ values: number[]; notes: number[] }[]>([]);
  let selected = $state(-1);
  let noteMode = $state(false);
  let elapsed = $state(0);
  let hints = $state(0);
  let best = $state(0);
  let ready = $state(false);
  let grid: HTMLDivElement;
  const conflicts = $derived(sudokuConflicts(values));
  const solved = $derived(ready && sudokuSolved(values, solution));
  const related = $derived(new Set(selected >= 0 ? peers(selected) : []));
  const focusDigit = $derived(selected >= 0 ? values[selected] : 0);
  const filled = $derived(values.filter(Boolean).length);
  const remaining = $derived(
    Array.from({ length: 10 }, (_, digit) => 9 - values.filter((value) => value === digit).length)
  );
  const bestKey = $derived(`public-game-sudoku-best-${level}`);

  const isGrid = (value: unknown, max: number) =>
    Array.isArray(value) &&
    value.length === 81 &&
    value.every((cell) => Number.isInteger(cell) && cell >= 0 && cell <= max);
  function isSave(value: unknown): value is Save {
    const save = value as Partial<Save> | null;
    return (
      !!save &&
      typeof save.level === 'string' &&
      save.level in sudokuLevels &&
      isGrid(save.puzzle, 9) &&
      isGrid(save.solution, 9) &&
      isGrid(save.values, 9) &&
      isGrid(save.notes, 1022) &&
      Number.isFinite(save.elapsed) &&
      Number.isInteger(save.hints) &&
      save.solution!.every(Boolean) &&
      save.puzzle!.every((cell, index) => !cell || (cell === save.solution![index] && save.values![index] === cell))
    );
  }
  function persist() {
    if (ready) saveJson(SAVE_KEY, { level, puzzle, solution, values, notes, elapsed, hints } satisfies Save);
  }
  function newPuzzle(nextLevel: SudokuLevel = level) {
    level = nextLevel;
    const generated = generateSudoku(level);
    puzzle = generated.puzzle;
    solution = generated.solution;
    values = generated.puzzle.slice();
    notes = empty();
    history = [];
    elapsed = 0;
    hints = 0;
    selected = values.findIndex((value) => !value);
    best = loadNumber(bestKey);
    ready = true;
    persist();
  }
  function commit(next: { values: number[]; notes: number[] }) {
    history = [...history.slice(-99), { values, notes }];
    values = next.values;
    notes = next.notes;
    if (sudokuSolved(values, solution)) {
      const time = Math.max(1, elapsed);
      if (!best || time < best) {
        best = time;
        saveNumber(bestKey, best);
      }
    }
    persist();
  }
  function input(digit: number) {
    if (!ready || solved || selected < 0 || puzzle[selected]) return;
    if (noteMode && digit && !values[selected]) commit({ values, notes: toggleNote(notes, selected, digit) });
    else if (values[selected] !== digit || notes[selected]) commit(writeDigit(values, notes, selected, digit));
  }
  function hint() {
    if (!ready || solved) return;
    const target =
      selected >= 0 && !puzzle[selected] && values[selected] !== solution[selected]
        ? selected
        : values.findIndex((value, index) => value !== solution[index]);
    if (target < 0) return;
    selected = target;
    hints += 1;
    commit(writeDigit(values, notes, target, solution[target]));
  }
  function undo() {
    const last = history.at(-1);
    if (!last) return;
    history = history.slice(0, -1);
    values = last.values;
    notes = last.notes;
    persist();
  }
  async function select(index: number) {
    selected = index;
    await tick();
    grid?.querySelector<HTMLButtonElement>(`[data-index="${index}"]`)?.focus();
  }
  function keydown(event: KeyboardEvent) {
    if (ignoredKey(event) || !ready) return;
    const key = event.key.toLowerCase();
    const moves: { [key: string]: [number, number] } = {
      arrowleft: [-1, 0],
      arrowright: [1, 0],
      arrowup: [0, -1],
      arrowdown: [0, 1]
    };
    if (moves[key]) {
      event.preventDefault();
      const from = selected < 0 ? 0 : selected;
      const [dx, dy] = moves[key];
      select(((Math.floor(from / 9) + dy + 9) % 9) * 9 + (((from % 9) + dx + 9) % 9));
    } else if (/^[1-9]$/.test(key)) {
      event.preventDefault();
      input(Number(key));
    } else if (key === 'backspace' || key === 'delete' || key === '0') {
      event.preventDefault();
      input(0);
    } else if (key === 'n') {
      noteMode = !noteMode;
    } else if (key === 'u') {
      undo();
    }
  }
  function label(index: number) {
    const place = `第 ${Math.floor(index / 9) + 1} 行第 ${(index % 9) + 1} 列`;
    if (puzzle[index]) return `${place}，题目数字 ${puzzle[index]}`;
    if (values[index]) return `${place}，填入 ${values[index]}${conflicts.has(index) ? '，有冲突' : ''}`;
    const marks = Array.from({ length: 9 }, (_, digit) => digit + 1).filter((digit) => notes[index] & (1 << digit));
    return marks.length ? `${place}，笔记 ${marks.join(' ')}` : `${place}，空`;
  }

  onMount(() => {
    const saved = loadJson(SAVE_KEY, isSave);
    if (saved && !sudokuSolved(saved.values, saved.solution)) {
      level = saved.level;
      puzzle = saved.puzzle;
      solution = saved.solution;
      values = saved.values;
      notes = saved.notes;
      elapsed = saved.elapsed;
      hints = saved.hints;
      selected = values.findIndex((value) => !value);
      best = loadNumber(bestKey);
      ready = true;
    } else newPuzzle(saved?.level ?? 'easy');
    const clock = setInterval(() => {
      if (!document.hidden && ready && !sudokuSolved(values, solution)) {
        elapsed += 1;
        if (elapsed % 5 === 0) persist();
      }
    }, 1000);
    return () => clearInterval(clock);
  });
</script>

<svelte:window onkeydown={keydown} />
<GameShell
  slug="sudoku"
  eyebrow="ONE TO NINE"
  intro="每一行、每一列、每个三乘三的宫里，1 到 9 各出现一次。"
  notes={['每道题都只有唯一解。', '笔记模式下可以在格子里记下候选数字。', '进度会自动保存，下次打开继续。']}
>
  <section class="gk-cabinet" aria-label="数独">
    <div class="gk-bar">
      <div class="gk-stats">
        <span class="gk-stat">用时 <strong>{formatClock(elapsed)}</strong></span>
        <span class="gk-stat">已填 <strong>{filled}<small>/81</small></strong></span>
        <span class="gk-stat">最快 <strong>{best ? formatClock(best) : '--:--'}</strong></span>
      </div>
      <div class="gk-actions">
        <div class="gk-segment" role="group" aria-label="难度">
          {#each Object.entries(sudokuLevels) as [id, item] (id)}
            <button type="button" aria-pressed={level === id} onclick={() => newPuzzle(id as SudokuLevel)}
              >{item.label}</button
            >
          {/each}
        </div>
        <button class="gk-btn" type="button" onclick={() => newPuzzle()}>换一题</button>
      </div>
    </div>
    <div class="gk-stage">
      <div class="layout">
        <div class="board-wrap">
          <div bind:this={grid} class="board" role="grid" aria-label="九乘九数独棋盘">
            {#each Array.from({ length: 9 }, (_, row) => row) as row (row)}
              <div class="row" role="row">
                {#each Array.from({ length: 9 }, (_, col) => row * 9 + col) as index (index)}
                  <button
                    type="button"
                    role="gridcell"
                    class="cell"
                    class:given={!!puzzle[index]}
                    class:selected={index === selected}
                    class:related={related.has(index)}
                    class:same={!!focusDigit && values[index] === focusDigit}
                    class:conflict={conflicts.has(index) && !puzzle[index]}
                    class:box-right={index % 9 === 2 || index % 9 === 5}
                    class:box-bottom={row === 2 || row === 5}
                    data-index={index}
                    tabindex={index === (selected < 0 ? 0 : selected) ? 0 : -1}
                    aria-label={label(index)}
                    aria-selected={index === selected}
                    onclick={() => (selected = index)}
                  >
                    {#if values[index]}
                      {values[index]}
                    {:else if notes[index]}
                      <span class="notes" aria-hidden="true"
                        >{#each Array.from({ length: 9 }, (_, digit) => digit + 1) as digit (digit)}<i
                            >{notes[index] & (1 << digit) ? digit : ''}</i
                          >{/each}</span
                      >
                    {/if}
                  </button>
                {/each}
              </div>
            {/each}
          </div>
          {#if solved}
            <GameOverlay
              kicker="SOLVED"
              title="完成！"
              detail={`用时 ${formatClock(elapsed)}${hints ? `，用了 ${hints} 次提示` : ''}${elapsed === best ? '，最快纪录' : ''}`}
            >
              <button class="gk-btn primary" type="button" onclick={() => newPuzzle()}>再来一题</button>
            </GameOverlay>
          {/if}
        </div>
        <div class="keypad">
          <div class="digits" role="group" aria-label="填写数字">
            {#each Array.from({ length: 9 }, (_, digit) => digit + 1) as digit (digit)}
              <button
                type="button"
                class="digit"
                disabled={remaining[digit] <= 0 && !noteMode}
                aria-label={`填写 ${digit}`}
                onclick={() => input(digit)}>{digit}<small>{Math.max(0, remaining[digit])}</small></button
              >
            {/each}
          </div>
          <div class="tools">
            <button class="gk-btn" type="button" aria-pressed={noteMode} onclick={() => (noteMode = !noteMode)}
              >笔记 {noteMode ? '开' : '关'}</button
            >
            <button class="gk-btn" type="button" onclick={() => input(0)}>擦除</button>
            <button class="gk-btn" type="button" disabled={!history.length} onclick={undo}>撤销</button>
            <button class="gk-btn" type="button" onclick={hint}>提示</button>
          </div>
        </div>
      </div>
    </div>
    <div class="gk-bar">
      <div class="gk-hints">
        <kbd>1–9</kbd><span>填写</span><kbd>⌫</kbd><span>擦除</span><kbd>N</kbd><span>笔记</span><kbd>U</kbd><span
          >撤销</span
        ><kbd>↑↓←→</kbd><span>移动</span>
      </div>
    </div>
  </section>
</GameShell>

<style>
  .layout {
    display: grid;
    grid-template-columns: minmax(0, 470px) 220px;
    gap: 22px;
    align-items: center;
    width: 100%;
    justify-content: center;
  }
  .board-wrap {
    position: relative;
    border-radius: 12px;
    overflow: hidden;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(9, 1fr);
    aspect-ratio: 1;
    border: 2px solid var(--text);
    border-radius: 12px;
    overflow: hidden;
    background: var(--content-card);
  }
  .row {
    display: contents;
  }
  .cell {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-right: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: var(--content-card);
    color: var(--focus);
    font: 500 clamp(1rem, 4.6vw, 1.55rem) / 1 var(--font-accent);
    cursor: pointer;
  }
  .cell:nth-child(9n) {
    border-right: 0;
  }
  .cell.box-right {
    border-right: 2px solid var(--text);
  }
  .cell.box-bottom {
    border-bottom: 2px solid var(--text);
  }
  .row:last-child .cell {
    border-bottom: 0;
  }
  .cell.given {
    color: var(--text);
    font-weight: 700;
  }
  .cell.related {
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
  }
  .cell.same {
    background: color-mix(in srgb, var(--primary) 18%, var(--content-card));
  }
  .cell.selected {
    background: color-mix(in srgb, var(--primary) 30%, var(--content-card));
  }
  .cell.conflict {
    color: var(--error);
    background: color-mix(in srgb, var(--error) 12%, var(--content-card));
  }
  .cell:focus-visible {
    outline: 2px solid var(--focus);
    outline-offset: -3px;
  }
  .notes {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    width: 100%;
    height: 100%;
    padding: 6%;
  }
  .notes i {
    display: grid;
    place-items: center;
    color: var(--muted);
    font: 400 clamp(0.42rem, 1.7vw, 0.6rem) / 1 var(--font-accent);
    font-style: normal;
  }
  .keypad {
    display: grid;
    gap: 12px;
  }
  .digits {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }
  .digit {
    display: grid;
    place-items: center;
    gap: 2px;
    min-height: 58px;
    padding: 6px 0;
    border: 1px solid var(--line);
    border-bottom-width: 3px;
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    font: 600 1.35rem/1 var(--font-accent);
  }
  .digit small {
    color: var(--muted);
    font: 0.55rem/1 var(--font-mono);
  }
  .digit:active {
    border-bottom-width: 1px;
  }
  .digit:disabled {
    opacity: 0.35;
  }
  .tools {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .gk-stat small {
    color: var(--muted);
    font-size: 0.7rem;
  }
  @media (max-width: 760px) {
    .layout {
      grid-template-columns: minmax(0, 470px);
      gap: 14px;
    }
    .keypad {
      grid-template-columns: 1fr;
    }
    .digits {
      grid-template-columns: repeat(9, 1fr);
      gap: 4px;
    }
    .digit {
      min-height: 50px;
      font-size: 1.1rem;
      border-radius: 9px;
    }
    .tools {
      grid-template-columns: repeat(4, 1fr);
    }
    .tools :global(.gk-btn) {
      padding-inline: 6px;
    }
  }
</style>
