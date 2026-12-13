import { describe, expect, it } from 'vitest';
import { createSnake, snakeInterval, stepSnake, turnSnake, type SnakeState } from '../../src/lib/games/snake';

const running = (patch: Partial<SnakeState> = {}): SnakeState => ({
  ...createSnake({ cols: 8, rows: 6 }, () => 0.99),
  status: 'running',
  ...patch
});

describe('snake rules', () => {
  it('moves forward one cell per tick and starts on the first turn', () => {
    const ready = createSnake({ cols: 8, rows: 6 }, () => 0.99);
    expect(stepSnake(ready)).toBe(ready);
    expect(turnSnake(ready, 'left')).toBe(ready);
    const started = turnSnake(ready, 'right');
    expect(started.status).toBe('running');
    const moved = stepSnake(started);
    expect(moved.snake[0]).toEqual({ x: ready.snake[0].x + 1, y: ready.snake[0].y });
    expect(moved.snake).toHaveLength(3);
  });

  it('queues at most two turns and never reverses into itself', () => {
    let game = running();
    game = turnSnake(game, 'left');
    expect(game.queue).toEqual([]);
    game = turnSnake(turnSnake(turnSnake(game, 'up'), 'left'), 'down');
    expect(game.queue).toEqual(['up', 'left']);
    game = stepSnake(game);
    expect(game.direction).toBe('up');
    expect(stepSnake(game).direction).toBe('left');
  });

  it('grows and places new food away from the body when eating', () => {
    const base = running();
    const head = base.snake[0];
    const game = stepSnake({ ...base, food: { x: head.x + 1, y: head.y } }, () => 0);
    expect(game.snake).toHaveLength(4);
    expect(game.eaten).toBe(1);
    expect(game.snake.some((cell) => cell.x === game.food!.x && cell.y === game.food!.y)).toBe(false);
    expect(snakeInterval(10)).toBeLessThan(snakeInterval(0));
  });

  it('ends at a wall, or wraps around in wrap mode', () => {
    const edge = running({
      snake: [
        { x: 7, y: 2 },
        { x: 6, y: 2 },
        { x: 5, y: 2 }
      ],
      food: { x: 0, y: 0 }
    });
    expect(stepSnake(edge).status).toBe('over');
    const wrapped = stepSnake({ ...edge, wrap: true });
    expect(wrapped.status).toBe('running');
    expect(wrapped.snake[0]).toEqual({ x: 0, y: 2 });
  });

  it('ends on its own body but may follow its tail', () => {
    const loop = [
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
      { x: 1, y: 3 }
    ];
    const bite = running({ snake: loop, direction: 'left', food: { x: 7, y: 5 } });
    expect(stepSnake(turnSnake(bite, 'down')).status).toBe('over');
    const chase = running({ snake: loop.slice(0, 4), direction: 'left', food: { x: 7, y: 5 } });
    expect(stepSnake(turnSnake(chase, 'down')).status).toBe('running');
  });
});
