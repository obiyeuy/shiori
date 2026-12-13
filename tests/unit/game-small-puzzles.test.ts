import { describe, expect, it } from 'vitest';
import { canMoveDisk, createHanoi, minHanoiMoves, moveDisk, selectPeg } from '../../src/lib/games/hanoi';
import { createLights, lightsHint, pressLight, toggleLights } from '../../src/lib/games/lights-out';
import { createMemory, flipCard, memoryFaces, settleMemory } from '../../src/lib/games/memory';
import { createSliding, isSolvable, isSolved, slideDirection, slideTile } from '../../src/lib/games/sliding';
import { seededRandom } from '../helpers/seeded-random';

describe('lights off', () => {
  it('toggles a cross and stays solvable through its hint trail', () => {
    expect(toggleLights(Array(25).fill(false), 5, 0).filter(Boolean)).toHaveLength(3);
    expect(toggleLights(Array(25).fill(false), 5, 12).filter(Boolean)).toHaveLength(5);
    for (let level = 1; level <= 12; level += 1) {
      let game = createLights(level, seededRandom(level));
      expect(game.lights.some(Boolean)).toBe(true);
      game = pressLight(game, 24);
      for (let step = 0; step < 30 && game.status === 'playing'; step += 1) game = pressLight(game, lightsHint(game));
      expect(game.status).toBe('won');
      expect(lightsHint(game)).toBe(-1);
    }
  });
});

describe('tower of hanoi', () => {
  it('only places smaller disks on larger ones and wins on the right peg', () => {
    let game = createHanoi(2);
    expect(minHanoiMoves(3)).toBe(7);
    expect(canMoveDisk(game.pegs, 1, 2)).toBe(false);
    game = moveDisk(game, 0, 1);
    expect(moveDisk(game, 0, 1).moves).toBe(1);
    game = selectPeg(selectPeg(game, 0), 2);
    // Disk 2 picked up from the right peg cannot go onto disk 1, so it stays in hand.
    const blocked = selectPeg(selectPeg(game, 2), 1);
    expect(blocked.selected).toBe(2);
    expect(blocked.moves).toBe(2);
    game = selectPeg(selectPeg(game, 1), 2);
    expect(game.status).toBe('won');
    expect(game.moves).toBe(3);
    expect(selectPeg(createHanoi(3), 1).selected).toBe(null);
  });
});

describe('memory match', () => {
  it('deals pairs, keeps matches and turns mismatches back', () => {
    const game = createMemory(8, seededRandom(4));
    expect(game.cards).toHaveLength(16);
    expect(new Set(game.cards.map((card) => card.face)).size).toBe(8);
    expect(memoryFaces.length).toBeGreaterThanOrEqual(18);
    const first = game.cards[0].face;
    const pair = game.cards.findIndex((card, index) => index > 0 && card.face === first);
    const other = game.cards.findIndex((card) => card.face !== first);
    const matched = flipCard(flipCard(game, 0), pair);
    expect(matched.cards[0].matched && matched.cards[pair].matched).toBe(true);
    expect(matched.moves).toBe(1);
    const wrong = flipCard(flipCard(game, 0), other);
    expect(wrong.open).toEqual([0, other]);
    expect(flipCard(wrong, pair)).toBe(wrong);
    expect(settleMemory(wrong).open).toEqual([]);
  });

  it('wins when every pair is found', () => {
    let game = createMemory(2, seededRandom(9));
    for (const face of new Set(game.cards.map((card) => card.face))) {
      const [a, b] = game.cards.flatMap((card, index) => (card.face === face ? [index] : []));
      game = flipCard(flipCard(game, a), b);
    }
    expect(game.status).toBe('won');
    expect(game.moves).toBe(2);
  });
});

describe('sliding puzzle', () => {
  it('only deals solvable, unsolved boards', () => {
    expect(isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 0], 3)).toBe(true);
    expect(isSolvable([2, 1, 3, 4, 5, 6, 7, 8, 0], 3)).toBe(false);
    expect(isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 14, 0], 4)).toBe(false);
    expect(isSolvable([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 0, 15], 4)).toBe(true);
    for (let seed = 1; seed <= 30; seed += 1)
      for (const size of [3, 4, 5]) {
        const game = createSliding(size, seededRandom(seed));
        expect(isSolvable(game.tiles, size)).toBe(true);
        expect(isSolved(game.tiles)).toBe(false);
      }
  });

  it('slides whole runs toward the gap and recognises the finish', () => {
    const game = { size: 3, tiles: [1, 2, 3, 4, 5, 6, 0, 7, 8], moves: 0, status: 'playing' as const };
    const run = slideTile(game, 8);
    expect(run.tiles).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
    expect(run.moves).toBe(2);
    expect(run.status).toBe('won');
    expect(slideTile(game, 4)).toBe(game);
    const keyed = slideDirection(game, 'left');
    expect(keyed.tiles).toEqual([1, 2, 3, 4, 5, 6, 7, 0, 8]);
    expect(slideDirection(game, 'right')).toBe(game);
  });
});
