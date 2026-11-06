export const WHACK_HOLES = 9;
export const WHACK_SECONDS = 30;

export type Mole = { id: number; hole: number; kind: 'normal' | 'gold'; up: number; hit: boolean };
export type WhackState = {
  status: 'ready' | 'running' | 'over';
  time: number;
  moles: Mole[];
  score: number;
  hits: number;
  escaped: number;
  combo: number;
  bestCombo: number;
  spawnIn: number;
  nextId: number;
};

const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

export function createWhack(): WhackState {
  return {
    status: 'ready',
    time: WHACK_SECONDS,
    moles: [],
    score: 0,
    hits: 0,
    escaped: 0,
    combo: 0,
    bestCombo: 0,
    spawnIn: 0.5,
    nextId: 1
  };
}

export function startWhack(state: WhackState): WhackState {
  return state.status === 'running' ? state : { ...createWhack(), status: 'running' };
}

export function stepWhack(state: WhackState, elapsed: number, random: () => number = Math.random): WhackState {
  if (state.status !== 'running') return state;
  const dt = Math.min(0.1, Math.max(0, elapsed));
  const time = Math.max(0, state.time - dt);
  const progress = 1 - time / WHACK_SECONDS;
  let escaped = state.escaped;
  let combo = state.combo;
  const moles = state.moles
    .map((mole) => ({ ...mole, up: mole.up - dt }))
    .filter((mole) => {
      if (mole.up > 0) return true;
      if (!mole.hit) {
        escaped += 1;
        combo = 0;
      }
      return false;
    });
  if (time <= 0) return { ...state, time: 0, moles: [], escaped, combo, status: 'over' };
  let spawnIn = state.spawnIn - dt;
  let nextId = state.nextId;
  const limit = 1 + Math.floor(progress * 2.6);
  if (spawnIn <= 0) {
    const taken = new Set(moles.map((mole) => mole.hole));
    const free = Array.from({ length: WHACK_HOLES }, (_, hole) => hole).filter((hole) => !taken.has(hole));
    if (free.length && moles.filter((mole) => !mole.hit).length < limit) {
      const gold = random() < 0.12;
      moles.push({
        id: nextId,
        hole: free[Math.floor(random() * free.length)],
        kind: gold ? 'gold' : 'normal',
        up: lerp(1.15, 0.62, progress) * (gold ? 0.72 : 1),
        hit: false
      });
      nextId += 1;
    }
    spawnIn = lerp(0.8, 0.36, progress) * (0.7 + random() * 0.6);
  }
  return { ...state, time, moles, escaped, combo, spawnIn, nextId };
}

export function whackHole(state: WhackState, hole: number): WhackState {
  if (state.status !== 'running') return state;
  const index = state.moles.findIndex((mole) => mole.hole === hole && !mole.hit);
  // A second tap on a mole that is already sinking is not a miss.
  if (index < 0) return state.moles.some((mole) => mole.hole === hole) ? state : { ...state, combo: 0 };
  const mole = state.moles[index];
  const moles = state.moles.slice();
  moles[index] = { ...mole, hit: true, up: Math.min(mole.up, 0.28) };
  const combo = state.combo + 1;
  const bonus = combo >= 5 ? 5 : 0;
  return {
    ...state,
    moles,
    score: state.score + (mole.kind === 'gold' ? 30 : 10) + bonus,
    hits: state.hits + 1,
    combo,
    bestCombo: Math.max(state.bestCombo, combo)
  };
}
