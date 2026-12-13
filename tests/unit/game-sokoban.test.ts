import { describe, expect, it } from 'vitest';
import {
  moveSokoban,
  parseSokoban,
  sokobanLevels,
  sokobanSolved,
  stepFrom,
  type SokobanState
} from '../../src/lib/games/sokoban';
import type { Direction } from '../../src/lib/games/kit';

const directions: Direction[] = ['up', 'down', 'left', 'right'];

function reachable(state: SokobanState, player: number, boxes: Set<number>) {
  const seen = new Set([player]);
  const stack = [player];
  while (stack.length) {
    const cell = stack.pop()!;
    for (const direction of directions) {
      const next = stepFrom(state, cell, direction);
      if (next >= 0 && !state.walls[next] && !boxes.has(next) && !seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return seen;
}

/** Breadth-first search over pushes; returns the fewest pushes or -1. */
function solvePushes(state: SokobanState) {
  const key = (player: number, boxes: number[]) =>
    `${Math.min(...reachable(state, player, new Set(boxes)))}|${boxes.join(',')}`;
  let frontier = [{ player: state.player, boxes: state.boxes }];
  const seen = new Set([key(state.player, state.boxes)]);
  for (let pushes = 0; frontier.length; pushes += 1) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      if (sokobanSolved({ boxes: node.boxes, goals: state.goals })) return pushes;
      const boxes = new Set(node.boxes);
      const area = reachable(state, node.player, boxes);
      for (const box of node.boxes)
        for (const direction of directions) {
          const behind = stepFrom(
            state,
            box,
            ({ up: 'down', down: 'up', left: 'right', right: 'left' } as const)[direction]
          );
          const ahead = stepFrom(state, box, direction);
          if (behind < 0 || ahead < 0 || !area.has(behind) || state.walls[ahead] || boxes.has(ahead)) continue;
          const moved = node.boxes.map((cell) => (cell === box ? ahead : cell)).sort((a, b) => a - b);
          const id = key(box, moved);
          if (seen.has(id)) continue;
          seen.add(id);
          next.push({ player: box, boxes: moved });
        }
    }
    frontier = next;
  }
  return -1;
}

describe('box pusher', () => {
  it('parses walls, goals, boxes and the inside floor', () => {
    const game = parseSokoban(['#####', '#@$.#', '#####']);
    expect(game.width).toBe(5);
    expect(game.player).toBe(6);
    expect(game.boxes).toEqual([7]);
    expect(game.goals[8]).toBe(true);
    expect(game.floor.filter(Boolean)).toHaveLength(3);
  });

  it('walks, pushes single boxes and refuses walls or double pushes', () => {
    const game = parseSokoban(['######', '#@$$.#', '#   .#', '######']);
    expect(moveSokoban(game, 'right')).toBe(game);
    expect(moveSokoban(game, 'up')).toBe(game);
    const walked = moveSokoban(game, 'down');
    expect(walked.player).toBe(13);
    expect(walked.pushes).toBe(0);
    const single = parseSokoban(['#####', '#@$.#', '#####']);
    const pushed = moveSokoban(single, 'right');
    expect(pushed.boxes).toEqual([8]);
    expect(pushed.status).toBe('won');
    expect(moveSokoban(pushed, 'left')).toBe(pushed);
  });

  it('ships only solvable levels with one goal per box', () => {
    for (const level of sokobanLevels) {
      const game = parseSokoban(level.rows);
      expect(game.player, level.name).toBeGreaterThanOrEqual(0);
      expect(game.goals.filter(Boolean).length, level.name).toBe(game.boxes.length);
      expect(
        game.boxes.every((box) => game.floor[box]),
        level.name
      ).toBe(true);
      expect(sokobanSolved(game), level.name).toBe(false);
      expect(solvePushes(game), level.name).toBeGreaterThan(0);
    }
  });
});
