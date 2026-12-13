import { describe, expect, it } from 'vitest';
import {
  chordCell,
  createMines,
  flagsLeft,
  neighbors,
  openCell,
  toggleFlag,
  type MineState
} from '../../src/lib/games/minesweeper';
import { seededRandom } from '../helpers/seeded-random';

/** A 4×3 board with mines at the given indices. */
function fixture(mines: number[]): MineState {
  const base = createMines(4, 3, mines.length);
  const cells = base.cells.map((cell, index) => ({ ...cell, mine: mines.includes(index) }));
  for (const [index, cell] of cells.entries())
    cell.adjacent = neighbors(base, index).filter((other) => cells[other].mine).length;
  return { ...base, cells, status: 'playing' };
}

describe('minesweeper rules', () => {
  it('keeps the first click and its neighbours free of mines', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const game = openCell(createMines(9, 9, 10), 40, seededRandom(seed));
      expect(game.cells.filter((cell) => cell.mine)).toHaveLength(10);
      expect([40, ...neighbors(game, 40)].some((index) => game.cells[index].mine)).toBe(false);
      expect(game.cells[40].open).toBe(true);
      expect(game.status === 'playing' || game.status === 'won').toBe(true);
    }
  });

  it('flood-opens empty areas up to the numbered border', () => {
    const game = openCell(fixture([3]), 8);
    expect(game.cells.filter((cell) => cell.open)).toHaveLength(11);
    expect(game.status).toBe('won');
    expect(game.cells[3].flag).toBe(true);
  });

  it('protects flagged cells and counts the flags left', () => {
    const flagged = toggleFlag(fixture([3, 11]), 0);
    expect(flagsLeft(flagged)).toBe(1);
    expect(openCell(flagged, 0).cells[0].open).toBe(false);
    expect(toggleFlag(flagged, 0).cells[0].flag).toBe(false);
  });

  it('does not start the game from a flagged first click', () => {
    const early = toggleFlag(createMines(9, 9, 10), 40);
    expect(openCell(early, 40)).toBe(early);
    const started = openCell(early, 0, seededRandom(4));
    expect(started.status).not.toBe('ready');
    expect(started.cells[40].flag).toBe(true);
  });

  it('chords a satisfied number and loses on a wrong flag', () => {
    const opened = openCell(fixture([3, 11]), 2);
    expect(opened.cells[2].adjacent).toBe(1);
    expect(chordCell(opened, 2)).toBe(opened);
    const flagged = toggleFlag(opened, 3);
    const chorded = chordCell(flagged, 2);
    expect(chorded.cells[6].open && chorded.cells[7].open && chorded.cells[1].open).toBe(true);
    const wrong = chordCell(toggleFlag(opened, 7), 2);
    expect(wrong.status).toBe('lost');
    expect(wrong.exploded).toBe(3);
  });

  it('ends the game when a mine opens and freezes afterwards', () => {
    const lost = openCell(fixture([5]), 5);
    expect(lost.status).toBe('lost');
    expect(lost.cells[5].open).toBe(true);
    expect(openCell(lost, 0)).toBe(lost);
    expect(toggleFlag(lost, 0)).toBe(lost);
  });
});
