import { describe, expect, it } from 'vitest';
import {
  FOUR_COLS,
  FOUR_ROWS,
  bestFourColumn,
  createFour,
  dropDisc,
  landingRow
} from '../../src/lib/games/connect-four';

const play = (columns: number[]) => columns.reduce(dropDisc, createFour());

describe('four in a row rules', () => {
  it('stacks discs from the bottom and rejects full columns', () => {
    const game = play([3, 3]);
    expect(game.board[(FOUR_ROWS - 1) * FOUR_COLS + 3]).toBe(1);
    expect(game.board[(FOUR_ROWS - 2) * FOUR_COLS + 3]).toBe(2);
    const full = play([0, 0, 0, 0, 0, 0]);
    expect(landingRow(full.board, 0)).toBe(-1);
    expect(dropDisc(full, 0)).toBe(full);
  });

  it('detects horizontal, vertical and diagonal fours', () => {
    expect(play([0, 0, 1, 1, 2, 2, 3]).winner).toBe(1);
    expect(play([0, 1, 0, 1, 0, 1, 0]).winner).toBe(1);
    const diagonal = play([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
    expect(diagonal.winner).toBe(1);
    expect(diagonal.line).toHaveLength(4);
    const anti = play([6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
    expect(anti.winner).toBe(1);
  });

  it('takes an immediate win and blocks an immediate loss', () => {
    const winning = play([0, 6, 0, 6, 0]);
    expect(bestFourColumn({ ...winning, turn: 1 }, 2)).toBe(0);
    const threat = play([0, 6, 1, 6, 2]);
    expect(bestFourColumn(threat, 4)).toBe(3);
  });
});
