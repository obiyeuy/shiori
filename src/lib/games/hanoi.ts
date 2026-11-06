export type HanoiState = {
  disks: number;
  /** Bottom to top; larger numbers are larger disks. */
  pegs: number[][];
  moves: number;
  selected: number | null;
  status: 'playing' | 'won';
};

export function createHanoi(disks = 4): HanoiState {
  return {
    disks,
    pegs: [Array.from({ length: disks }, (_, index) => disks - index), [], []],
    moves: 0,
    selected: null,
    status: 'playing'
  };
}

export function minHanoiMoves(disks: number) {
  return 2 ** disks - 1;
}

export function canMoveDisk(pegs: number[][], from: number, to: number) {
  const disk = pegs[from]?.at(-1);
  if (disk === undefined || from === to || !pegs[to]) return false;
  const top = pegs[to].at(-1);
  return top === undefined || top > disk;
}

export function moveDisk(state: HanoiState, from: number, to: number): HanoiState {
  if (state.status === 'won' || !canMoveDisk(state.pegs, from, to)) return { ...state, selected: null };
  const pegs = state.pegs.map((peg) => peg.slice());
  pegs[to].push(pegs[from].pop()!);
  return {
    ...state,
    pegs,
    moves: state.moves + 1,
    selected: null,
    status: pegs[2].length === state.disks ? 'won' : 'playing'
  };
}

/**
 * Click-to-move: first pick a peg with disks, then pick where its top disk goes.
 * A target that would put a larger disk on a smaller one keeps the disk in hand.
 */
export function selectPeg(state: HanoiState, peg: number): HanoiState {
  if (state.status === 'won') return state;
  if (state.selected === null) return state.pegs[peg].length ? { ...state, selected: peg } : state;
  if (state.selected === peg) return { ...state, selected: null };
  if (!canMoveDisk(state.pegs, state.selected, peg)) return state;
  return moveDisk(state, state.selected, peg);
}
