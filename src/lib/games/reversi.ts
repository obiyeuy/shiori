export type Disc = 0 | 1 | 2;
export type ReversiState = {
  board: Disc[];
  /** Black (1) moves first. */
  turn: 1 | 2;
  over: boolean;
  /** The side that had to pass on the latest move, or 0. */
  passed: Disc;
  last: number;
  flipped: number[];
};

const directions = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
];

const weights = [
  120, -20, 20, 5, 5, 20, -20, 120, -20, -40, -5, -5, -5, -5, -40, -20, 20, -5, 15, 3, 3, 15, -5, 20, 5, -5, 3, 3, 3, 3,
  -5, 5, 5, -5, 3, 3, 3, 3, -5, 5, 20, -5, 15, 3, 3, 15, -5, 20, -20, -40, -5, -5, -5, -5, -40, -20, 120, -20, 20, 5, 5,
  20, -20, 120
];

/** For every cell, the cells walking outward in each direction; a ray shorter than two cannot bracket. */
const rays: readonly (readonly number[])[][] = Array.from({ length: 64 }, (_, index) =>
  directions
    .map(([dx, dy]) => {
      const ray: number[] = [];
      for (let x = (index % 8) + dx, y = Math.floor(index / 8) + dy; x >= 0 && y >= 0 && x < 8 && y < 8;) {
        ray.push(y * 8 + x);
        x += dx;
        y += dy;
      }
      return ray;
    })
    .filter((ray) => ray.length >= 2)
);

/** Search order: corners first, the cells next to empty corners last. */
const byWeight = Array.from({ length: 64 }, (_, index) => index).sort((a, b) => weights[b] - weights[a]);

type Cells = ArrayLike<number>;

/** How many opponent discs a move by `player` brackets along one ray (0 when none). */
function bracket(board: Cells, ray: readonly number[], player: number) {
  const opponent = 3 - player;
  let run = 0;
  while (run < ray.length && board[ray[run]] === opponent) run += 1;
  return run > 0 && run < ray.length && board[ray[run]] === player ? run : 0;
}

function canPlay(board: Cells, index: number, player: number) {
  if (board[index] !== 0) return false;
  for (const ray of rays[index]) if (bracket(board, ray, player)) return true;
  return false;
}

export function createReversi(): ReversiState {
  const board: Disc[] = Array(64).fill(0);
  board[27] = 2;
  board[28] = 1;
  board[35] = 1;
  board[36] = 2;
  return { board, turn: 1, over: false, passed: 0, last: -1, flipped: [] };
}

const other = (player: 1 | 2): 1 | 2 => (player === 1 ? 2 : 1);

export function flipsFor(board: Disc[], index: number, player: 1 | 2) {
  if (board[index] !== 0) return [];
  const flips: number[] = [];
  for (const ray of rays[index]) {
    const run = bracket(board, ray, player);
    for (let step = 0; step < run; step += 1) flips.push(ray[step]);
  }
  return flips;
}

export function legalMoves(board: Disc[], player: 1 | 2) {
  const moves: number[] = [];
  for (let index = 0; index < 64; index += 1) if (canPlay(board, index, player)) moves.push(index);
  return moves;
}

function apply(board: Disc[], index: number, player: 1 | 2) {
  const flipped = flipsFor(board, index, player);
  const next = board.slice();
  next[index] = player;
  for (const cell of flipped) next[cell] = player;
  return { board: next, flipped };
}

export function playReversi(state: ReversiState, index: number): ReversiState {
  if (state.over) return state;
  const { board, flipped } = apply(state.board, index, state.turn);
  if (!flipped.length) return state;
  const opponent = other(state.turn);
  if (legalMoves(board, opponent).length)
    return { board, turn: opponent, over: false, passed: 0, last: index, flipped };
  if (legalMoves(board, state.turn).length)
    return { board, turn: state.turn, over: false, passed: opponent, last: index, flipped };
  return { board, turn: opponent, over: true, passed: 0, last: index, flipped };
}

export function countDiscs(board: Disc[]) {
  let black = 0,
    white = 0;
  for (const disc of board) {
    if (disc === 1) black += 1;
    if (disc === 2) white += 1;
  }
  return { black, white };
}

/** Mutable search state: one board changed in place and restored after each move. */
type Search = { board: Int8Array; undo: number[]; nodes: number; deadline: number; aborted: boolean };

function place(search: Search, index: number, player: number) {
  let count = 0;
  for (const ray of rays[index]) {
    const run = bracket(search.board, ray, player);
    for (let step = 0; step < run; step += 1) {
      search.board[ray[step]] = player;
      search.undo.push(ray[step]);
    }
    count += run;
  }
  search.board[index] = player;
  return count;
}

function unplace(search: Search, index: number, opponent: number, count: number) {
  search.board[index] = 0;
  for (let step = 0; step < count; step += 1) search.board[search.undo.pop()!] = opponent;
}

function mobility(board: Cells, player: number) {
  let count = 0;
  for (let index = 0; index < 64; index += 1) if (canPlay(board, index, player)) count += 1;
  return count;
}

function evaluate(board: Cells, player: number) {
  const opponent = 3 - player;
  let score = 0;
  for (let index = 0; index < 64; index += 1) {
    if (board[index] === player) score += weights[index];
    else if (board[index] === opponent) score -= weights[index];
  }
  return score + 6 * (mobility(board, player) - mobility(board, opponent));
}

function finalScore(board: Cells, player: number) {
  let difference = 0;
  for (let index = 0; index < 64; index += 1) {
    if (board[index] === player) difference += 1;
    else if (board[index] !== 0) difference -= 1;
  }
  return difference * 10_000;
}

/** Negamax with alpha-beta from the side to move; a pass keeps the depth. */
function negamax(search: Search, player: number, depth: number, alpha: number, beta: number, passed: boolean): number {
  search.nodes += 1;
  if ((search.nodes & 1023) === 0 && performance.now() > search.deadline) search.aborted = true;
  if (search.aborted) return 0;
  const opponent = 3 - player;
  let any = false;
  let best = -Infinity;
  for (const index of byWeight) {
    if (!canPlay(search.board, index, player)) continue;
    any = true;
    if (depth === 0) break;
    const count = place(search, index, player);
    const value = -negamax(search, opponent, depth - 1, -beta, -alpha, false);
    unplace(search, index, opponent, count);
    if (search.aborted) return 0;
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  if (!any) {
    if (passed) return finalScore(search.board, player);
    return -negamax(search, opponent, depth, -beta, -alpha, true);
  }
  return depth === 0 ? evaluate(search.board, player) : best;
}

/** Root moves that share the best value at `depth`, or null when time ran out first. */
function bestAtDepth(search: Search, moves: number[], player: 1 | 2, depth: number) {
  let bestValue = -Infinity;
  let best: number[] = [];
  for (const move of moves) {
    const count = place(search, move, player);
    // A window just below the best so far keeps exact values for ties and prunes worse moves.
    const value = -negamax(search, other(player), depth - 1, -Infinity, 1 - bestValue, false);
    unplace(search, move, other(player), count);
    if (search.aborted) return null;
    if (value > bestValue) {
      bestValue = value;
      best = [move];
    } else if (value === bestValue) best.push(move);
  }
  return best;
}

/**
 * Picks a move by looking `depth` plies ahead. With a time budget the search deepens step by
 * step and keeps the deepest finished answer, so a slow device still answers on time.
 */
export function bestReversiMove(
  board: Disc[],
  player: 1 | 2,
  depth = 3,
  random: () => number = Math.random,
  budgetMs = Infinity
) {
  let moves = legalMoves(board, player).sort((a, b) => weights[b] - weights[a]);
  if (moves.length <= 1) return moves.length ? moves[0] : -1;
  const search: Search = {
    board: Int8Array.from(board),
    undo: [],
    nodes: 0,
    deadline: performance.now() + budgetMs,
    aborted: false
  };
  let chosen = [moves[0]];
  for (let level = Number.isFinite(budgetMs) ? 1 : depth; level <= depth; level += 1) {
    const best = bestAtDepth(search, moves, player, level);
    if (!best) break;
    chosen = best;
    moves = [...best, ...moves.filter((move) => !best.includes(move))];
  }
  return chosen[Math.floor(random() * chosen.length)];
}

export function emptyCells(board: Disc[]) {
  return board.filter((disc) => disc === 0).length;
}
