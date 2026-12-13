import { shuffle } from './kit';

export type SudokuLevel = 'easy' | 'medium' | 'hard';
export const sudokuLevels: Record<SudokuLevel, { label: string; givens: number }> = {
  easy: { label: '简单', givens: 38 },
  medium: { label: '中等', givens: 31 },
  hard: { label: '困难', givens: 26 }
};

const rowOf = (index: number) => Math.floor(index / 9);
const colOf = (index: number) => index % 9;
const boxOf = (index: number) => Math.floor(rowOf(index) / 3) * 3 + Math.floor(colOf(index) / 3);
const ALL = 0b1111111110;

const peerTable: readonly (readonly number[])[] = Array.from({ length: 81 }, (_, index) => {
  const result: number[] = [];
  for (let other = 0; other < 81; other += 1)
    if (
      other !== index &&
      (rowOf(other) === rowOf(index) || colOf(other) === colOf(index) || boxOf(other) === boxOf(index))
    )
      result.push(other);
  return result;
});

/** The 20 cells sharing a row, column or box with `index` (computed once). */
export function peers(index: number): readonly number[] {
  return peerTable[index] ?? [];
}

function masks(grid: number[]) {
  const rows = Array(9).fill(0),
    cols = Array(9).fill(0),
    boxes = Array(9).fill(0);
  for (let index = 0; index < 81; index += 1) {
    const value = grid[index];
    if (!value) continue;
    const bit = 1 << value;
    rows[rowOf(index)] |= bit;
    cols[colOf(index)] |= bit;
    boxes[boxOf(index)] |= bit;
  }
  return { rows, cols, boxes };
}

/** Counts solutions up to `limit`, branching on the cell with the fewest candidates. */
export function countSolutions(input: number[], limit = 2) {
  const grid = input.slice();
  const { rows, cols, boxes } = masks(grid);
  let count = 0;
  const solve = (): boolean => {
    let target = -1;
    let options = 0;
    let fewest = 10;
    for (let index = 0; index < 81; index += 1) {
      if (grid[index]) continue;
      const free = ALL & ~(rows[rowOf(index)] | cols[colOf(index)] | boxes[boxOf(index)]);
      let bits = 0;
      for (let value = free; value; value &= value - 1) bits += 1;
      if (bits < fewest) {
        fewest = bits;
        target = index;
        options = free;
        if (bits <= 1) break;
      }
    }
    if (target < 0) {
      count += 1;
      return count >= limit;
    }
    for (let value = 1; value <= 9; value += 1) {
      const bit = 1 << value;
      if (!(options & bit)) continue;
      grid[target] = value;
      rows[rowOf(target)] |= bit;
      cols[colOf(target)] |= bit;
      boxes[boxOf(target)] |= bit;
      const done = solve();
      grid[target] = 0;
      rows[rowOf(target)] &= ~bit;
      cols[colOf(target)] &= ~bit;
      boxes[boxOf(target)] &= ~bit;
      if (done) return true;
    }
    return false;
  };
  solve();
  return count;
}

/** A complete, valid grid filled by randomised backtracking. */
export function generateSolution(random: () => number = Math.random) {
  const grid = Array(81).fill(0);
  const { rows, cols, boxes } = masks(grid);
  const fill = (index: number): boolean => {
    if (index === 81) return true;
    for (const value of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], random)) {
      const bit = 1 << value;
      if ((rows[rowOf(index)] | cols[colOf(index)] | boxes[boxOf(index)]) & bit) continue;
      grid[index] = value;
      rows[rowOf(index)] |= bit;
      cols[colOf(index)] |= bit;
      boxes[boxOf(index)] |= bit;
      if (fill(index + 1)) return true;
      grid[index] = 0;
      rows[rowOf(index)] &= ~bit;
      cols[colOf(index)] &= ~bit;
      boxes[boxOf(index)] &= ~bit;
    }
    return false;
  };
  fill(0);
  return grid;
}

/** Removes clues one by one, keeping only removals that leave exactly one solution. */
export function generateSudoku(level: SudokuLevel = 'medium', random: () => number = Math.random) {
  const solution = generateSolution(random);
  const puzzle = solution.slice();
  let givens = 81;
  for (const index of shuffle(
    Array.from({ length: 81 }, (_, cell) => cell),
    random
  )) {
    if (givens <= sudokuLevels[level].givens) break;
    const kept = puzzle[index];
    puzzle[index] = 0;
    if (countSolutions(puzzle, 2) === 1) givens -= 1;
    else puzzle[index] = kept;
  }
  return { puzzle, solution };
}

/** Cells whose digit repeats in their row, column or box. */
export function sudokuConflicts(values: number[]) {
  const conflicts = new Set<number>();
  for (let index = 0; index < 81; index += 1) {
    if (!values[index]) continue;
    for (const other of peers(index)) if (values[other] === values[index]) conflicts.add(index);
  }
  return conflicts;
}

export function sudokuSolved(values: number[], solution: number[]) {
  return values.every((value, index) => value === solution[index]);
}

/** Writes a digit (0 clears) and removes that digit from the pencil marks of the cell's peers. */
export function writeDigit(values: number[], notes: number[], index: number, digit: number) {
  const nextValues = values.slice();
  const nextNotes = notes.slice();
  nextValues[index] = digit;
  nextNotes[index] = 0;
  if (digit) for (const other of peers(index)) nextNotes[other] &= ~(1 << digit);
  return { values: nextValues, notes: nextNotes };
}

export function toggleNote(notes: number[], index: number, digit: number) {
  const next = notes.slice();
  next[index] ^= 1 << digit;
  return next;
}
