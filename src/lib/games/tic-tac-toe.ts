export type Mark = '' | 'X' | 'O';

const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

export function ticWinner(board: Mark[]): { winner: Mark; line: number[] } {
  for (const line of lines) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return { winner: board[a], line };
  }
  return { winner: '', line: [] };
}

export function ticFull(board: Mark[]) {
  return board.every(Boolean);
}

/** Whose turn it is: X always opens. */
export function ticTurn(board: Mark[]): 'X' | 'O' {
  const xs = board.filter((mark) => mark === 'X').length;
  const os = board.filter((mark) => mark === 'O').length;
  return xs > os ? 'O' : 'X';
}

/** Scores of every position seen so far, keyed by board and side; there are only a few thousand. */
const scores = new Map<string, number>();

/** Minimax value for `me`. A win with more empty cells left (a faster win) scores higher. */
function score(board: Mark[], me: 'X' | 'O'): number {
  const key = `${me}${board.map((mark) => mark || '.').join('')}`;
  const known = scores.get(key);
  if (known !== undefined) return known;
  const { winner } = ticWinner(board);
  const empty = board.filter((mark) => !mark).length;
  let best: number;
  if (winner) best = winner === me ? 10 + empty : -10 - empty;
  else if (!empty) best = 0;
  else {
    const turn = ticTurn(board);
    best = turn === me ? -Infinity : Infinity;
    for (let index = 0; index < 9; index += 1) {
      if (board[index]) continue;
      board[index] = turn;
      const value = score(board, me);
      board[index] = '';
      best = turn === me ? Math.max(best, value) : Math.min(best, value);
    }
  }
  scores.set(key, best);
  return best;
}

/** Perfect play by full minimax; ties between equally good cells are broken at random. */
export function bestTicMove(board: Mark[], random: () => number = Math.random) {
  const me = ticTurn(board);
  const scratch = board.slice();
  let best: number[] = [];
  let bestValue = -Infinity;
  for (let index = 0; index < 9; index += 1) {
    if (scratch[index]) continue;
    scratch[index] = me;
    const value = score(scratch, me);
    scratch[index] = '';
    if (value > bestValue) {
      bestValue = value;
      best = [index];
    } else if (value === bestValue) best.push(index);
  }
  return best.length ? best[Math.floor(random() * best.length)] : -1;
}

export function randomTicMove(board: Mark[], random: () => number = Math.random) {
  const open = board.map((mark, index) => (mark ? -1 : index)).filter((index) => index >= 0);
  return open.length ? open[Math.floor(random() * open.length)] : -1;
}
