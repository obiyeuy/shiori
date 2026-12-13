import { describe, expect, it } from 'vitest';
import {
  BALL_RADIUS,
  BREAKOUT_HEIGHT,
  BREAKOUT_WIDTH,
  PADDLE_Y,
  breakoutLevels,
  buildBricks,
  createBreakout,
  launchBall,
  movePaddle,
  nextBreakoutLevel,
  stepBreakout,
  type BreakoutState
} from '../../src/lib/games/breakout';

const flying = (ball: BreakoutState['ball'], patch: Partial<BreakoutState> = {}): BreakoutState => ({
  ...createBreakout(),
  status: 'running',
  bricks: [],
  ball,
  ...patch
});

describe('brick breaker rules', () => {
  it('builds every level inside the field', () => {
    for (let level = 1; level <= breakoutLevels.length; level += 1) {
      const bricks = buildBricks(level);
      expect(bricks.length).toBeGreaterThan(10);
      expect(bricks.every((brick) => brick.x >= 0 && brick.x + brick.w <= BREAKOUT_WIDTH)).toBe(true);
    }
  });

  it('keeps the ball on the paddle until launch', () => {
    const game = movePaddle(createBreakout(), 100);
    expect(game.ball.x).toBe(100);
    expect(stepBreakout(game, 0.016)).toBe(game);
    const launched = launchBall(game, () => 0.5);
    expect(launched.status).toBe('running');
    expect(launched.ball.vy).toBeLessThan(0);
    expect(movePaddle(game, -50).paddle).toBe(game.paddleWidth / 2);
  });

  it('bounces off walls and angles off the paddle edge', () => {
    const wall = stepBreakout(flying({ x: BALL_RADIUS + 1, y: 200, vx: -300, vy: -10 }), 0.02);
    expect(wall.ball.vx).toBeGreaterThan(0);
    const edge = stepBreakout(flying({ x: 270, y: PADDLE_Y - BALL_RADIUS - 2, vx: 0, vy: 300 }), 0.02);
    expect(edge.ball.vy).toBeLessThan(0);
    expect(edge.ball.vx).toBeGreaterThan(0);
  });

  it('breaks bricks, scores, and clears the level', () => {
    const brick = { x: 100, y: 100, w: 40, h: 16, hp: 1, max: 1 };
    const tough = { ...brick, x: 300, hp: 2, max: 2 };
    const hit = stepBreakout(flying({ x: 120, y: 125, vx: 0, vy: -300 }, { bricks: [brick, tough], score: 0 }), 0.03);
    expect(hit.bricks).toHaveLength(1);
    expect(hit.score).toBe(10);
    expect(hit.ball.vy).toBeGreaterThan(0);
    const cleared = stepBreakout(flying({ x: 120, y: 125, vx: 0, vy: -300 }, { bricks: [brick] }), 0.03);
    expect(cleared.status).toBe('cleared');
    const next = nextBreakoutLevel(cleared);
    expect(next.level).toBe(2);
    expect(next.status).toBe('serve');
    expect(next.bricks).toEqual(buildBricks(2));
  });

  it('loses a life below the paddle and ends after the last one', () => {
    const falling = { x: 40, y: BREAKOUT_HEIGHT - 2, vx: 0, vy: 400 };
    const lost = stepBreakout(flying(falling), 0.05);
    expect(lost.lives).toBe(2);
    expect(lost.status).toBe('serve');
    expect(stepBreakout(flying(falling, { lives: 1 }), 0.05).status).toBe('over');
  });
});
