import {describe, expect, it} from 'vitest';
import {canMove, mergeLine, moveBoard} from '../../src/lib/games/2048';

describe('2048 game rules', () => {
  it('merges each tile once and scores the merged values', () => {
    expect(mergeLine([2, 2, 2, 2])).toEqual({line: [4, 4, 0, 0], gain: 8});
    expect(mergeLine([2, 2, 4, 0])).toEqual({line: [4, 4, 0, 0], gain: 4});
    expect(mergeLine([0, 4, 0, 4])).toEqual({line: [8, 0, 0, 0], gain: 8});
  });

  it('moves in every direction without mutating the input', () => {
    const row = [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(moveBoard(row, 'left')).toEqual({
      board: [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      gain: 4,
      changed: true,
    });
    expect(moveBoard(row, 'right').board).toEqual([
      0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(moveBoard(row, 'left').changed).toBe(true);
    expect(row).toEqual([2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    const column = [2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(moveBoard(column, 'up').board).toEqual([
      4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(moveBoard(column, 'down').board).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0,
    ]);
  });

  it('detects moves while a cell is empty or adjacent values match', () => {
    expect(canMove([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(false);
    expect(canMove([2, 2, 4, 8, 4, 8, 16, 32, 8, 16, 32, 64, 16, 32, 64, 128])).toBe(
      true,
    );
    expect(canMove([0, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(true);
  });
});
