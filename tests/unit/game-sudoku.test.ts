import { describe, expect, it } from 'vitest';
import {
  countSolutions,
  generateSolution,
  generateSudoku,
  peers,
  sudokuConflicts,
  sudokuLevels,
  sudokuSolved,
  toggleNote,
  writeDigit
} from '../../src/lib/games/sudoku';
import { seededRandom } from '../helpers/seeded-random';

const valid = (grid: number[]) =>
  grid.every((value, index) => value >= 1 && value <= 9 && peers(index).every((other) => grid[other] !== value));

describe('sudoku generator', () => {
  it('fills a complete valid grid', () => {
    expect(peers(0)).toHaveLength(20);
    expect(valid(generateSolution(seededRandom(2)))).toBe(true);
  });

  it('removes clues while keeping exactly one solution', () => {
    for (const level of ['easy', 'hard'] as const) {
      const { puzzle, solution } = generateSudoku(level, seededRandom(level.length));
      const givens = puzzle.filter(Boolean).length;
      expect(givens).toBeGreaterThanOrEqual(sudokuLevels[level].givens);
      expect(givens).toBeLessThan(sudokuLevels[level].givens + 8);
      expect(puzzle.every((value, index) => value === 0 || value === solution[index])).toBe(true);
      expect(countSolutions(puzzle)).toBe(1);
      expect(valid(solution)).toBe(true);
    }
  });

  it('counts multiple solutions on an empty grid up to the limit', () => {
    expect(countSolutions(Array(81).fill(0), 2)).toBe(2);
  });
});

describe('sudoku play', () => {
  it('marks repeated digits and recognises the solution', () => {
    const solution = generateSolution(seededRandom(5));
    const values = solution.slice();
    expect(sudokuSolved(values, solution)).toBe(true);
    expect(sudokuConflicts(values).size).toBe(0);
    values[1] = values[0];
    expect(sudokuConflicts(values).has(0)).toBe(true);
    expect(sudokuConflicts(values).has(1)).toBe(true);
  });

  it('clears matching pencil marks from peers when a digit is written', () => {
    let notes = Array(81).fill(0);
    notes = toggleNote(notes, 1, 4);
    notes = toggleNote(notes, 80, 4);
    expect(notes[1]).toBe(1 << 4);
    const written = writeDigit(Array(81).fill(0), notes, 0, 4);
    expect(written.values[0]).toBe(4);
    expect(written.notes[1]).toBe(0);
    expect(written.notes[80]).toBe(1 << 4);
    expect(toggleNote(notes, 1, 4)[1]).toBe(0);
  });
});
