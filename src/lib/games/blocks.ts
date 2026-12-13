import { shuffle } from './kit';

export const BLOCKS_COLS = 10;
export const BLOCKS_ROWS = 20;
/** Milliseconds a landed piece waits before it locks. Moving or rotating it starts the wait again. */
export const LOCK_DELAY = 500;
/** How many moves of a landed piece may restart its wait, so a piece cannot be stalled forever. */
export const LOCK_RESETS = 15;

export type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
export const pieceTypes: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
export type ActivePiece = { type: PieceType; rotation: number; x: number; y: number };
export type BlocksState = {
  board: (PieceType | null)[];
  piece: ActivePiece;
  queue: PieceType[];
  status: 'ready' | 'running' | 'over';
  score: number;
  lines: number;
  level: number;
  /** Rows removed by the latest lock. */
  cleared: number[];
  /** Milliseconds gathered toward the next gravity row. */
  fall: number;
  /** Milliseconds left before a landed piece locks, or -1 while it can still fall. */
  lock: number;
  /** Lock waits restarted by moving the current piece. */
  resets: number;
  /** The piece set aside with hold. */
  hold: PieceType | null;
  /** Hold works once per piece. */
  held: boolean;
};

const shapes: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ],
  O: [
    [1, 1],
    [1, 1]
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0]
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0]
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0]
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0]
  ]
};

const lineScores = [0, 100, 300, 500, 800];
const kicks = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-2, 0],
  [2, 0],
  [0, -1],
  [-1, -1],
  [1, -1]
];

/** Filled offsets of a piece type at a rotation (0–3, clockwise). */
export function shapeCells(type: PieceType, rotation: number) {
  const matrix = shapes[type];
  const size = matrix.length;
  const turns = ((rotation % 4) + 4) % 4;
  const cells: { x: number; y: number }[] = [];
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      if (!matrix[y][x]) continue;
      let cx = x,
        cy = y;
      for (let turn = 0; turn < turns; turn += 1) [cx, cy] = [size - 1 - cy, cx];
      cells.push({ x: cx, y: cy });
    }
  return cells;
}

export function pieceCells(piece: ActivePiece) {
  return shapeCells(piece.type, piece.rotation).map((cell) => ({ x: piece.x + cell.x, y: piece.y + cell.y }));
}

export function collides(board: BlocksState['board'], piece: ActivePiece) {
  return pieceCells(piece).some(
    ({ x, y }) => x < 0 || x >= BLOCKS_COLS || y >= BLOCKS_ROWS || (y >= 0 && board[y * BLOCKS_COLS + x] !== null)
  );
}

function spawn(type: PieceType): ActivePiece {
  return { type, rotation: 0, x: Math.floor((BLOCKS_COLS - shapes[type].length) / 2), y: 0 };
}

function refill(queue: PieceType[], random: () => number) {
  return queue.length >= pieceTypes.length ? queue : [...queue, ...shuffle(pieceTypes, random)];
}

/** Fields that start over for every new piece. */
const freshPiece = { fall: 0, lock: -1, resets: 0 };

export function createBlocks(random: () => number = Math.random): BlocksState {
  const queue = refill(refill([], random), random);
  const [first, ...rest] = queue;
  return {
    board: Array(BLOCKS_COLS * BLOCKS_ROWS).fill(null),
    piece: spawn(first),
    queue: rest,
    status: 'ready',
    score: 0,
    lines: 0,
    level: 1,
    cleared: [],
    ...freshPiece,
    hold: null,
    held: false
  };
}

export function startBlocks(state: BlocksState): BlocksState {
  return state.status === 'ready' ? { ...state, status: 'running' } : state;
}

function resting(board: BlocksState['board'], piece: ActivePiece) {
  return collides(board, { ...piece, y: piece.y + 1 });
}

/** A first landing gets the full wait; once the restarts are used up it locks at once. */
function landingWait(state: BlocksState) {
  return state.resets >= LOCK_RESETS ? 0 : LOCK_DELAY;
}

/** Places a moved piece and keeps the lock wait in step with where it ended up. */
function moved(state: BlocksState, piece: ActivePiece): BlocksState {
  const landed = state.lock >= 0;
  const resets = landed ? state.resets + 1 : state.resets;
  let lock = -1;
  if (resting(state.board, piece)) {
    if (!landed) lock = landingWait(state);
    else lock = state.resets < LOCK_RESETS ? LOCK_DELAY : state.lock;
  }
  return { ...state, piece, lock, resets, cleared: [] };
}

function attempt(state: BlocksState, piece: ActivePiece): BlocksState {
  if (state.status !== 'running' || collides(state.board, piece)) return state;
  return moved(state, piece);
}

export function shiftBlocks(state: BlocksState, dx: number) {
  return attempt(state, { ...state.piece, x: state.piece.x + dx });
}

export function rotateBlocks(state: BlocksState, direction: 1 | -1 = 1): BlocksState {
  if (state.status !== 'running' || state.piece.type === 'O') return state;
  const rotation = (state.piece.rotation + direction + 4) % 4;
  for (const [dx, dy] of kicks) {
    const piece = { ...state.piece, rotation, x: state.piece.x + dx, y: state.piece.y + dy };
    if (!collides(state.board, piece)) return moved(state, piece);
  }
  return state;
}

function lockPiece(state: BlocksState, random: () => number): BlocksState {
  const board = state.board.slice();
  const cells = pieceCells(state.piece);
  if (cells.some((cell) => cell.y < 0)) return { ...state, status: 'over' };
  for (const { x, y } of cells) board[y * BLOCKS_COLS + x] = state.piece.type;
  const cleared: number[] = [];
  for (let row = 0; row < BLOCKS_ROWS; row += 1)
    if (board.slice(row * BLOCKS_COLS, (row + 1) * BLOCKS_COLS).every(Boolean)) cleared.push(row);
  const kept = board.filter((_, index) => !cleared.includes(Math.floor(index / BLOCKS_COLS)));
  const nextBoard = [...Array(cleared.length * BLOCKS_COLS).fill(null), ...kept];
  const lines = state.lines + cleared.length;
  const queue = refill(state.queue, random);
  const [type, ...rest] = queue;
  const piece = spawn(type);
  return {
    ...state,
    ...freshPiece,
    board: nextBoard,
    piece,
    queue: rest,
    score: state.score + lineScores[cleared.length] * state.level,
    lines,
    level: Math.floor(lines / 10) + 1,
    cleared,
    held: false,
    status: collides(nextBoard, piece) ? 'over' : 'running'
  };
}

/**
 * Moves time forward: the piece falls one row per gravity interval, and once it rests on
 * something it waits LOCK_DELAY before locking, so it can still slide or turn into a gap.
 */
export function advanceBlocks(state: BlocksState, ms: number, random: () => number = Math.random): BlocksState {
  if (state.status !== 'running') return state;
  const step = Math.max(0, ms);
  if (resting(state.board, state.piece)) {
    const left = (state.lock >= 0 ? state.lock : landingWait(state)) - step;
    return left <= 0 ? lockPiece(state, random) : { ...state, lock: left, fall: 0 };
  }
  const interval = gravityInterval(state.level);
  let fall = state.fall + step;
  let piece = state.piece;
  while (fall >= interval && !resting(state.board, piece)) {
    piece = { ...piece, y: piece.y + 1 };
    fall -= interval;
  }
  const cleared = piece === state.piece ? state.cleared : [];
  if (resting(state.board, piece)) return { ...state, piece, cleared, fall: 0, lock: landingWait(state) };
  return { ...state, piece, cleared, fall, lock: -1 };
}

/** One row down at once, or lock when the piece already rests on something. */
export function softDropBlocks(state: BlocksState, random: () => number = Math.random): BlocksState {
  if (state.status !== 'running') return state;
  const lower = { ...state.piece, y: state.piece.y + 1 };
  if (collides(state.board, lower)) return lockPiece(state, random);
  return { ...moved(state, lower), score: state.score + 1, fall: 0 };
}

export function dropDistance(state: BlocksState) {
  let distance = 0;
  while (!collides(state.board, { ...state.piece, y: state.piece.y + distance + 1 })) distance += 1;
  return distance;
}

export function hardDropBlocks(state: BlocksState, random: () => number = Math.random): BlocksState {
  if (state.status !== 'running') return state;
  const distance = dropDistance(state);
  return lockPiece(
    { ...state, piece: { ...state.piece, y: state.piece.y + distance }, score: state.score + distance * 2 },
    random
  );
}

/** Sets the current piece aside and brings out the held one (or the next one), once per piece. */
export function holdBlocks(state: BlocksState, random: () => number = Math.random): BlocksState {
  if (state.status !== 'running' || state.held) return state;
  let queue = state.queue;
  let type = state.hold;
  if (type === null) {
    [type, ...queue] = refill(queue, random);
  }
  const piece = spawn(type);
  return {
    ...state,
    ...freshPiece,
    piece,
    queue,
    hold: state.piece.type,
    held: true,
    cleared: [],
    status: collides(state.board, piece) ? 'over' : 'running'
  };
}

/** Milliseconds per gravity row for a level. */
export function gravityInterval(level: number) {
  return Math.max(70, Math.round(800 * Math.pow(0.84, level - 1)));
}
