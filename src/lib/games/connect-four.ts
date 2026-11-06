export const FOUR_COLS = 7;
export const FOUR_ROWS = 6;

export type FourDisc = 0 | 1 | 2;
export type FourState = {
  /** Row-major, row 0 at the top. */
  board: FourDisc[];
  turn: 1 | 2;
  winner: FourDisc;
  line: number[];
  draw: boolean;
  moves: number[];
};

const directions = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1]
];
const columnOrder = [3, 2, 4, 1, 5, 0, 6];

export function createFour(): FourState {
  return { board: Array(FOUR_COLS * FOUR_ROWS).fill(0), turn: 1, winner: 0, line: [], draw: false, moves: [] };
}

/** The row a disc dropped in `column` lands on, or -1 when the column is full. */
export function landingRow(board: FourDisc[], column: number) {
  for (let row = FOUR_ROWS - 1; row >= 0; row -= 1) if (board[row * FOUR_COLS + column] === 0) return row;
  return -1;
}

export function fourLine(board: FourDisc[], index: number) {
  const disc = board[index];
  if (!disc) return [];
  const x0 = index % FOUR_COLS,
    y0 = Math.floor(index / FOUR_COLS);
  for (const [dx, dy] of directions) {
    const line = [index];
    for (const sign of [1, -1]) {
      let x = x0 + dx * sign,
        y = y0 + dy * sign;
      while (x >= 0 && y >= 0 && x < FOUR_COLS && y < FOUR_ROWS && board[y * FOUR_COLS + x] === disc) {
        line.push(y * FOUR_COLS + x);
        x += dx * sign;
        y += dy * sign;
      }
    }
    if (line.length >= 4) return line.sort((a, b) => a - b);
  }
  return [];
}

export function dropDisc(state: FourState, column: number): FourState {
  if (state.winner || state.draw || column < 0 || column >= FOUR_COLS) return state;
  const row = landingRow(state.board, column);
  if (row < 0) return state;
  const index = row * FOUR_COLS + column;
  const board = state.board.slice();
  board[index] = state.turn;
  const line = fourLine(board, index);
  const moves = [...state.moves, index];
  return {
    board,
    turn: state.turn === 1 ? 2 : 1,
    winner: line.length ? state.turn : 0,
    line,
    draw: !line.length && moves.length === board.length,
    moves
  };
}

function windowValue(cells: FourDisc[], player: 1 | 2) {
  const opponent = player === 1 ? 2 : 1;
  const own = cells.filter((cell) => cell === player).length;
  const theirs = cells.filter((cell) => cell === opponent).length;
  const empty = 4 - own - theirs;
  if (own === 3 && empty === 1) return 5;
  if (own === 2 && empty === 2) return 2;
  if (theirs === 3 && empty === 1) return -4;
  return 0;
}

function evaluate(board: FourDisc[], player: 1 | 2) {
  let score = 0;
  for (let row = 0; row < FOUR_ROWS; row += 1) if (board[row * FOUR_COLS + 3] === player) score += 3;
  for (let row = 0; row < FOUR_ROWS; row += 1)
    for (let column = 0; column < FOUR_COLS; column += 1)
      for (const [dx, dy] of directions) {
        const endX = column + dx * 3,
          endY = row + dy * 3;
        if (endX < 0 || endX >= FOUR_COLS || endY < 0 || endY >= FOUR_ROWS) continue;
        const cells: FourDisc[] = [];
        for (let step = 0; step < 4; step += 1) cells.push(board[(row + dy * step) * FOUR_COLS + column + dx * step]);
        score += windowValue(cells, player);
      }
  return score;
}

function negamax(board: FourDisc[], player: 1 | 2, depth: number, alpha: number, beta: number): number {
  const opponent = player === 1 ? 2 : 1;
  const open = columnOrder.filter((column) => landingRow(board, column) >= 0);
  if (!open.length) return 0;
  // Win now if possible; sooner wins score higher.
  for (const column of open) {
    const index = landingRow(board, column) * FOUR_COLS + column;
    board[index] = player;
    const won = fourLine(board, index).length > 0;
    board[index] = 0;
    if (won) return 100_000 + depth;
  }
  if (depth === 0) return evaluate(board, player);
  let best = -Infinity;
  for (const column of open) {
    const index = landingRow(board, column) * FOUR_COLS + column;
    board[index] = player;
    const value = -negamax(board, opponent, depth - 1, -beta, -alpha);
    board[index] = 0;
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** Best column for the side to move; `depth` sets the strength. */
export function bestFourColumn(state: FourState, depth = 5, random: () => number = Math.random) {
  const board = state.board.slice();
  const player = state.turn;
  const open = columnOrder.filter((column) => landingRow(board, column) >= 0);
  let best: number[] = [];
  let bestValue = -Infinity;
  for (const column of open) {
    const index = landingRow(board, column) * FOUR_COLS + column;
    board[index] = player;
    const value = fourLine(board, index).length
      ? 1_000_000
      : -negamax(board, player === 1 ? 2 : 1, depth - 1, -Infinity, Infinity);
    board[index] = 0;
    if (value > bestValue) {
      bestValue = value;
      best = [column];
    } else if (value === bestValue) best.push(column);
  }
  return best.length ? best[Math.floor(random() * best.length)] : -1;
}
