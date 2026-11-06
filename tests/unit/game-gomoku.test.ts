import { describe, expect, it } from 'vitest';
import { bestGomokuMove, createGomoku, placeStone, undoMoves, winningLine } from '../../src/lib/games/gomoku';

const at = (x: number, y: number, size = 15) => y * size + x;
const play = (moves: number[]) => moves.reduce(placeStone, createGomoku());

describe('gomoku rules', () => {
  it('detects five in a row in every direction', () => {
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1]
    ]) {
      const moves: number[] = [];
      for (let step = 0; step < 5; step += 1) {
        moves.push(at(5 + dx * step, 7 + dy * step));
        if (step < 4) moves.push(at(step, 0));
      }
      const game = play(moves);
      expect(game.winner).toBe(1);
      expect(game.line).toHaveLength(5);
      expect(placeStone(game, at(14, 14))).toBe(game);
    }
  });

  it('does not join stones across the board edge', () => {
    const board = createGomoku().board.slice();
    for (const index of [at(12, 3), at(13, 3), at(14, 3), at(0, 4), at(1, 4)]) board[index] = 1;
    expect(winningLine(board, 15, at(14, 3))).toEqual([]);
  });

  it('opens in the centre, completes its own five and blocks the opponent', () => {
    expect(bestGomokuMove(createGomoku())).toBe(at(7, 7));
    const blocks = play([at(3, 3), at(10, 10), at(4, 3), at(10, 11), at(5, 3), at(11, 12), at(6, 3)]);
    expect([at(2, 3), at(7, 3)]).toContain(bestGomokuMove(blocks, () => 0));
    const wins = play([at(3, 3), at(9, 9), at(4, 3), at(9, 10), at(5, 3), at(9, 11), at(0, 14), at(9, 12)]);
    const finisher = bestGomokuMove({ ...wins, turn: 2 }, () => 0);
    expect([at(9, 8), at(9, 13)]).toContain(finisher);
  });

  it('still completes or blocks a five on the easy level', () => {
    for (let seed = 0; seed < 8; seed += 1) {
      const random = () => (seed + 0.5) / 8;
      const blocks = play([at(3, 3), at(10, 10), at(4, 3), at(10, 11), at(5, 3), at(11, 12), at(6, 3)]);
      expect([at(2, 3), at(7, 3)]).toContain(bestGomokuMove(blocks, random, 'easy'));
      const wins = play([at(3, 3), at(9, 9), at(4, 3), at(9, 10), at(5, 3), at(9, 11), at(0, 14), at(9, 12)]);
      expect([at(9, 8), at(9, 13)]).toContain(bestGomokuMove({ ...wins, turn: 2 }, random, 'easy'));
    }
  });

  it('undoes moves by replaying the remaining history', () => {
    const game = play([at(7, 7), at(8, 8), at(6, 6)]);
    const undone = undoMoves(game, 2);
    expect(undone.moves).toEqual([at(7, 7)]);
    expect(undone.turn).toBe(2);
    expect(undone.board.filter(Boolean)).toHaveLength(1);
  });
});
