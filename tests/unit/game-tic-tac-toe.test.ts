import { describe, expect, it } from 'vitest';
import { bestTicMove, randomTicMove, ticFull, ticTurn, ticWinner, type Mark } from '../../src/lib/games/tic-tac-toe';

const board = (text: string) => [...text].map((mark) => (mark === '.' ? '' : mark)) as Mark[];

describe('tic-tac-toe rules', () => {
  it('finds winners, turns and draws', () => {
    expect(ticWinner(board('XXXOO....'))).toEqual({ winner: 'X', line: [0, 1, 2] });
    expect(ticWinner(board('O.XOX.O..')).winner).toBe('O');
    expect(ticTurn(board('X........'))).toBe('O');
    expect(ticFull(board('XOXXOOOXX'))).toBe(true);
    expect(randomTicMove(board('XOXXOOOX.'))).toBe(8);
  });

  it('takes a win before blocking', () => {
    expect(bestTicMove(board('OO.XX....'))).toBe(5);
    expect(bestTicMove(board('XX.O.....'))).toBe(2);
  });

  it('never loses with perfect play from either side', () => {
    const outcomes = new Set<string>();
    const explore = (cells: Mark[], ai: 'X' | 'O') => {
      const { winner } = ticWinner(cells);
      if (winner || ticFull(cells)) {
        outcomes.add(winner || 'draw');
        expect(winner).not.toBe(ai === 'X' ? 'O' : 'X');
        return;
      }
      if (ticTurn(cells) === ai) {
        const next = cells.slice();
        next[bestTicMove(cells, () => 0)] = ai;
        explore(next, ai);
        return;
      }
      for (let index = 0; index < 9; index += 1) {
        if (cells[index]) continue;
        const next = cells.slice();
        next[index] = ticTurn(cells);
        explore(next, ai);
      }
    };
    explore(Array(9).fill(''), 'O');
    explore(Array(9).fill(''), 'X');
    expect(outcomes.has('draw')).toBe(true);
  });
});
