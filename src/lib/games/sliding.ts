import type { Direction } from './kit';

export type SlidingState = {
  size: number;
  /** Row-major; 0 is the empty slot. */
  tiles: number[];
  moves: number;
  status: 'playing' | 'won';
};

export function solvedTiles(size: number) {
  return [...Array.from({ length: size * size - 1 }, (_, index) => index + 1), 0];
}

export function isSolved(tiles: number[]) {
  return tiles.every((tile, index) => tile === (index === tiles.length - 1 ? 0 : index + 1));
}

/** Standard parity rule: odd widths need even inversions; even widths also count the blank row from the bottom. */
export function isSolvable(tiles: number[], size: number) {
  const values = tiles.filter(Boolean);
  let inversions = 0;
  for (let a = 0; a < values.length; a += 1)
    for (let b = a + 1; b < values.length; b += 1) if (values[a] > values[b]) inversions += 1;
  if (size % 2 === 1) return inversions % 2 === 0;
  const blankRowFromBottom = size - Math.floor(tiles.indexOf(0) / size);
  return (inversions + blankRowFromBottom) % 2 === 1;
}

export function createSliding(size = 4, random: () => number = Math.random): SlidingState {
  for (;;) {
    const tiles = solvedTiles(size);
    for (let index = tiles.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [tiles[index], tiles[other]] = [tiles[other], tiles[index]];
    }
    if (!isSolvable(tiles, size)) {
      // Swapping two numbered tiles flips the parity.
      const [a, b] = tiles.map((tile, index) => (tile ? index : -1)).filter((index) => index >= 0);
      [tiles[a], tiles[b]] = [tiles[b], tiles[a]];
    }
    if (!isSolved(tiles)) return { size, tiles, moves: 0, status: 'playing' };
  }
}

/** Clicking any tile in the blank's row or column slides the whole run toward the gap. */
export function slideTile(state: SlidingState, index: number): SlidingState {
  if (state.status === 'won') return state;
  const { size } = state;
  const blank = state.tiles.indexOf(0);
  const sameRow = Math.floor(blank / size) === Math.floor(index / size);
  const sameColumn = blank % size === index % size;
  if (index === blank || (!sameRow && !sameColumn)) return state;
  const step = sameRow ? (index > blank ? 1 : -1) : index > blank ? size : -size;
  const tiles = state.tiles.slice();
  let gap = blank;
  while (gap !== index) {
    tiles[gap] = tiles[gap + step];
    gap += step;
  }
  tiles[index] = 0;
  const moves = state.moves + Math.abs(index - blank) / Math.abs(step);
  return { ...state, tiles, moves, status: isSolved(tiles) ? 'won' : 'playing' };
}

/** Arrow keys move the tile next to the gap in that direction (← slides the tile right of the gap). */
export function slideDirection(state: SlidingState, direction: Direction): SlidingState {
  const { size } = state;
  const blank = state.tiles.indexOf(0);
  const x = blank % size,
    y = Math.floor(blank / size);
  const source = { left: [x + 1, y], right: [x - 1, y], up: [x, y + 1], down: [x, y - 1] }[direction];
  if (source[0] < 0 || source[1] < 0 || source[0] >= size || source[1] >= size) return state;
  return slideTile(state, source[1] * size + source[0]);
}
