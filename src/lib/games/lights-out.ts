export type LightsState = {
  size: number;
  lights: boolean[];
  /** Presses that switch every light off from here; kept in step with each press. */
  solution: boolean[];
  level: number;
  moves: number;
  hints: number;
  status: 'playing' | 'won';
};

export function pressPattern(size: number, index: number) {
  const x = index % size,
    y = Math.floor(index / size);
  const cells = [index];
  if (x > 0) cells.push(index - 1);
  if (x < size - 1) cells.push(index + 1);
  if (y > 0) cells.push(index - size);
  if (y < size - 1) cells.push(index + size);
  return cells;
}

export function toggleLights(lights: boolean[], size: number, index: number) {
  const next = lights.slice();
  for (const cell of pressPattern(size, index)) next[cell] = !next[cell];
  return next;
}

/** Builds a level by pressing random cells on a dark board, so it is always solvable. */
export function createLights(level = 1, random: () => number = Math.random, size = 5): LightsState {
  const presses = Math.min(3 + level, Math.floor((size * size * 3) / 5));
  for (;;) {
    const solution = Array(size * size).fill(false);
    let lights = Array(size * size).fill(false);
    const pool = Array.from({ length: size * size }, (_, index) => index);
    for (let count = 0; count < presses; count += 1) {
      const pick = pool.splice(Math.floor(random() * pool.length), 1)[0];
      solution[pick] = true;
      lights = toggleLights(lights, size, pick);
    }
    if (lights.some(Boolean)) return { size, lights, solution, level, moves: 0, hints: 0, status: 'playing' };
  }
}

export function pressLight(state: LightsState, index: number): LightsState {
  if (state.status === 'won') return state;
  const lights = toggleLights(state.lights, state.size, index);
  const solution = state.solution.slice();
  solution[index] = !solution[index];
  return { ...state, lights, solution, moves: state.moves + 1, status: lights.some(Boolean) ? 'playing' : 'won' };
}

export function lightsHint(state: LightsState) {
  return state.status === 'won' ? -1 : state.solution.findIndex(Boolean);
}
