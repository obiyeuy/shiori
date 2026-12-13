export type Stone = 0 | 1 | 2;
export type GomokuState = {
  size: number;
  board: Stone[];
  /** Black (1) always moves first. */
  turn: 1 | 2;
  moves: number[];
  winner: Stone;
  line: number[];
  draw: boolean;
};

const directions = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1]
];

export function createGomoku(size = 15): GomokuState {
  return { size, board: Array(size * size).fill(0), turn: 1, moves: [], winner: 0, line: [], draw: false };
}

function inside(size: number, x: number, y: number) {
  return x >= 0 && y >= 0 && x < size && y < size;
}

/** The five (or longer) run through `index`, if its stone completes one. */
export function winningLine(board: Stone[], size: number, index: number) {
  const stone = board[index];
  if (!stone) return [];
  const x0 = index % size,
    y0 = Math.floor(index / size);
  for (const [dx, dy] of directions) {
    const line = [index];
    for (const sign of [1, -1]) {
      let x = x0 + dx * sign,
        y = y0 + dy * sign;
      while (inside(size, x, y) && board[y * size + x] === stone) {
        line.push(y * size + x);
        x += dx * sign;
        y += dy * sign;
      }
    }
    if (line.length >= 5) return line.sort((a, b) => a - b);
  }
  return [];
}

export function placeStone(state: GomokuState, index: number): GomokuState {
  if (state.winner || state.draw || state.board[index] !== 0) return state;
  const board = state.board.slice();
  board[index] = state.turn;
  const line = winningLine(board, state.size, index);
  const moves = [...state.moves, index];
  return {
    ...state,
    board,
    moves,
    turn: state.turn === 1 ? 2 : 1,
    winner: line.length ? state.turn : 0,
    line,
    draw: !line.length && moves.length === board.length
  };
}

export function undoMoves(state: GomokuState, count: number): GomokuState {
  let next = createGomoku(state.size);
  for (const index of state.moves.slice(0, Math.max(0, state.moves.length - count))) next = placeStone(next, index);
  return next;
}

const windowScores = [0, 1, 12, 160, 4200, 1_000_000];

/** How much a stone of `stone` at `index` builds, counting every five-cell window through it. */
function potential(board: Stone[], size: number, index: number, stone: 1 | 2) {
  const x0 = index % size,
    y0 = Math.floor(index / size);
  let score = 0;
  for (const [dx, dy] of directions) {
    for (let start = -4; start <= 0; start += 1) {
      let own = 1;
      let blocked = false;
      for (let step = start; step < start + 5; step += 1) {
        if (step === 0) continue;
        const x = x0 + dx * step,
          y = y0 + dy * step;
        if (!inside(size, x, y)) {
          blocked = true;
          break;
        }
        const value = board[y * size + x];
        if (value === stone) own += 1;
        else if (value !== 0) {
          blocked = true;
          break;
        }
      }
      if (!blocked) score += windowScores[own];
    }
  }
  return score;
}

export type GomokuLevel = 'easy' | 'normal';
const FIVE = windowScores[5];

/**
 * A heuristic opponent: attack where it builds most, defend where the other side would.
 * The easy level guards less and picks among its better ideas, but it still completes or
 * blocks a five.
 */
export function bestGomokuMove(state: GomokuState, random: () => number = Math.random, level: GomokuLevel = 'normal') {
  const weights = level === 'easy' ? { attack: 1, defend: 0.5 } : { attack: 1.08, defend: 1 };
  const { board, size } = state;
  const me = state.turn;
  const them = me === 1 ? 2 : 1;
  const center = Math.floor(size / 2) * size + Math.floor(size / 2);
  if (!state.moves.length) return center;
  const candidates = new Set<number>();
  for (const index of state.moves) {
    const x0 = index % size,
      y0 = Math.floor(index / size);
    for (let dy = -2; dy <= 2; dy += 1)
      for (let dx = -2; dx <= 2; dx += 1) {
        const x = x0 + dx,
          y = y0 + dy;
        if (inside(size, x, y) && board[y * size + x] === 0) candidates.add(y * size + x);
      }
  }
  let best = -1;
  let bestScore = -Infinity;
  let urgent = false;
  const scored: { index: number; score: number }[] = [];
  for (const index of candidates) {
    const attack = potential(board, size, index, me);
    const defend = potential(board, size, index, them);
    const x = index % size,
      y = Math.floor(index / size);
    const centrality = -(Math.abs(x - (size - 1) / 2) + Math.abs(y - (size - 1) / 2)) * 0.5;
    const score = attack * weights.attack + defend * weights.defend + centrality;
    if (attack >= FIVE || defend >= FIVE) urgent = true;
    scored.push({ index, score });
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  if (level === 'easy' && !urgent) {
    const top = scored.sort((a, b) => b.score - a.score).slice(0, 4);
    return top[Math.floor(random() * top.length)].index;
  }
  const close = scored.filter((item) => item.score >= bestScore - Math.max(4, Math.abs(bestScore) * 0.02));
  return close.length > 1 ? close[Math.floor(random() * close.length)].index : best;
}
