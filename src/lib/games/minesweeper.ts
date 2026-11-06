export type MineCell = { mine: boolean; adjacent: number; open: boolean; flag: boolean };
export type MineState = {
  cols: number;
  rows: number;
  mines: number;
  cells: MineCell[];
  status: 'ready' | 'playing' | 'won' | 'lost';
  /** The mine that ended the game, or -1. */
  exploded: number;
};
export type MineLevel = 'easy' | 'medium' | 'hard';

export const mineLevels: Record<MineLevel, { label: string; cols: number; rows: number; mines: number }> = {
  easy: { label: '初级', cols: 9, rows: 9, mines: 10 },
  medium: { label: '中级', cols: 16, rows: 16, mines: 40 },
  hard: { label: '高级', cols: 30, rows: 16, mines: 99 }
};

export function createMines(cols: number, rows: number, mines: number): MineState {
  return {
    cols,
    rows,
    mines: Math.min(mines, cols * rows - 1),
    cells: Array.from({ length: cols * rows }, () => ({ mine: false, adjacent: 0, open: false, flag: false })),
    status: 'ready',
    exploded: -1
  };
}

export function neighbors(state: Pick<MineState, 'cols' | 'rows'>, index: number) {
  const x = index % state.cols;
  const y = Math.floor(index / state.cols);
  const result: number[] = [];
  for (let dy = -1; dy <= 1; dy += 1)
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx,
        ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < state.cols && ny < state.rows) result.push(ny * state.cols + nx);
    }
  return result;
}

/** Mines go in after the first click, away from it (and its neighbours when there is room). */
export function placeMines(state: MineState, safe: number, random: () => number = Math.random): MineState {
  const around = new Set([safe, ...neighbors(state, safe)]);
  const excluded = state.cells.length - around.size >= state.mines ? around : new Set([safe]);
  const pool = state.cells.map((_, index) => index).filter((index) => !excluded.has(index));
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  const mined = new Set(pool.slice(0, state.mines));
  const cells = state.cells.map((cell, index) => ({ ...cell, mine: mined.has(index) }));
  for (const [index, cell] of cells.entries())
    cell.adjacent = neighbors(state, index).filter((other) => cells[other].mine).length;
  return { ...state, cells, status: 'playing' };
}

function finish(state: MineState, cells: MineCell[]): MineState {
  const safeLeft = cells.some((cell) => !cell.mine && !cell.open);
  if (safeLeft) return { ...state, cells };
  return { ...state, cells: cells.map((cell) => (cell.mine ? { ...cell, flag: true } : cell)), status: 'won' };
}

function reveal(state: MineState, start: number[]): MineState {
  const cells = state.cells.map((cell) => ({ ...cell }));
  const stack = start.filter((index) => !cells[index].open && !cells[index].flag);
  const hit = stack.find((index) => cells[index].mine);
  if (hit !== undefined) {
    for (const cell of cells) if (cell.mine && !cell.flag) cell.open = true;
    return { ...state, cells, status: 'lost', exploded: hit };
  }
  while (stack.length) {
    const index = stack.pop()!;
    const cell = cells[index];
    if (cell.open || cell.flag) continue;
    cell.open = true;
    if (cell.adjacent === 0)
      for (const other of neighbors(state, index)) if (!cells[other].open && !cells[other].mine) stack.push(other);
  }
  return finish(state, cells);
}

export function openCell(state: MineState, index: number, random: () => number = Math.random): MineState {
  if (state.status === 'won' || state.status === 'lost' || state.cells[index].flag) return state;
  const ready = state.status === 'ready' ? placeMines(state, index, random) : state;
  if (ready.cells[index].open) return chordCell(ready, index);
  return reveal(ready, [index]);
}

/** Opening a satisfied number opens every unflagged neighbour at once. */
export function chordCell(state: MineState, index: number): MineState {
  const cell = state.cells[index];
  if (state.status !== 'playing' || !cell.open || cell.adjacent === 0) return state;
  const around = neighbors(state, index);
  const flags = around.filter((other) => state.cells[other].flag).length;
  if (flags !== cell.adjacent) return state;
  const closed = around.filter((other) => !state.cells[other].open && !state.cells[other].flag);
  return closed.length ? reveal(state, closed) : state;
}

export function toggleFlag(state: MineState, index: number): MineState {
  const cell = state.cells[index];
  if (state.status === 'won' || state.status === 'lost' || cell.open) return state;
  const cells = state.cells.slice();
  cells[index] = { ...cell, flag: !cell.flag };
  return { ...state, cells };
}

export function flagsLeft(state: MineState) {
  return state.mines - state.cells.filter((cell) => cell.flag).length;
}
