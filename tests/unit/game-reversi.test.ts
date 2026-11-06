import { describe, expect, it } from 'vitest';
import {
  bestReversiMove,
  countDiscs,
  createReversi,
  flipsFor,
  legalMoves,
  playReversi,
  type Disc
} from '../../src/lib/games/reversi';

describe('reversi rules', () => {
  it('starts with four legal moves for black', () => {
    const game = createReversi();
    expect(legalMoves(game.board, 1)).toEqual([19, 26, 37, 44]);
    expect(countDiscs(game.board)).toEqual({ black: 2, white: 2 });
  });

  it('flips every bracketed line and hands the turn over', () => {
    const game = playReversi(createReversi(), 19);
    expect(game.board[19]).toBe(1);
    expect(game.board[27]).toBe(1);
    expect(game.flipped).toEqual([27]);
    expect(game.turn).toBe(2);
    expect(playReversi(game, 0)).toBe(game);
    expect(flipsFor(game.board, 19, 2)).toEqual([]);
  });

  it('passes when the opponent has no move and ends when neither side can move', () => {
    const board: Disc[] = Array(64).fill(0);
    board[0] = 1;
    board[1] = 2;
    const passing = playReversi({ ...createReversi(), board, turn: 1 }, 2);
    expect(passing.over).toBe(true);
    expect(countDiscs(passing.board)).toEqual({ black: 3, white: 0 });
    // White keeps one disc beside a black corner it can never bracket, so it must pass.
    const pass: Disc[] = Array(64).fill(0);
    pass[0] = 1;
    pass[1] = 2;
    pass[62] = 2;
    pass[63] = 1;
    const after = playReversi({ ...createReversi(), board: pass, turn: 1 }, 2);
    expect(after.over).toBe(false);
    expect(after.turn).toBe(1);
    expect(after.passed).toBe(2);
    expect(legalMoves(after.board, 1)).toEqual([61]);
  });

  it('answers within its time budget with a legal move', () => {
    let game = createReversi();
    for (let turn = 0; turn < 16 && !game.over; turn += 1)
      game = playReversi(game, legalMoves(game.board, game.turn)[0]);
    const start = performance.now();
    const move = bestReversiMove(game.board, game.turn, 12, () => 0, 40);
    expect(performance.now() - start).toBeLessThan(400);
    expect(legalMoves(game.board, game.turn)).toContain(move);
  });

  it('chooses a legal move and takes an open corner', () => {
    const game = createReversi();
    expect(legalMoves(game.board, 1)).toContain(bestReversiMove(game.board, 1, 3));
    const board: Disc[] = Array(64).fill(0);
    board[9] = 2;
    board[18] = 1;
    board[34] = 1;
    board[35] = 2;
    expect(legalMoves(board, 1)).toEqual([0, 36]);
    expect(bestReversiMove(board, 1, 1)).toBe(0);
    // Looking deeper, the corner leads to a 3–3 dead end, so a stronger search keeps playing instead.
    expect(bestReversiMove(board, 1, 2)).toBe(36);
  });
});
