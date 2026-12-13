import { describe, expect, it } from 'vitest';
import {
  AI_X,
  PLAYER_X,
  PONG_BALL,
  PONG_HEIGHT,
  PONG_TARGET,
  PONG_WIDTH,
  createPong,
  movePlayer,
  pongLevels,
  startPong,
  stepPong,
  type PongState
} from '../../src/lib/games/pong';

const still = { axis: 0 as const };
const rally = (ball: PongState['ball'], patch: Partial<PongState> = {}): PongState => ({
  ...createPong(),
  status: 'running',
  ball,
  ...patch
});

describe('paddle rally rules', () => {
  it('waits for the start and serves from the centre', () => {
    const game = createPong();
    expect(stepPong(game, 0.016, still)).toBe(game);
    const served = startPong(game, () => 0.5);
    expect(served.status).toBe('running');
    expect(served.ball.vx).toBeGreaterThan(0);
    expect(movePlayer(game, -100).player).toBeGreaterThan(0);
  });

  it('bounces off the edges and speeds up on each return', () => {
    const top = stepPong(rally({ x: 240, y: PONG_BALL + 1, vx: 100, vy: -200 }), 0.02, still);
    expect(top.ball.vy).toBeGreaterThan(0);
    const returned = stepPong(
      rally({ x: PLAYER_X + 12, y: PONG_HEIGHT / 2, vx: -300, vy: 0 }, { speed: 300 }),
      0.02,
      still
    );
    expect(returned.ball.vx).toBeGreaterThan(0);
    expect(returned.speed).toBeGreaterThan(300);
  });

  it('scores a point and serves again after a pause', () => {
    const missed = stepPong(rally({ x: 3, y: 20, vx: -400, vy: 0 }, { player: 250 }), 0.05, still);
    expect(missed.score).toEqual({ player: 0, ai: 1 });
    expect(missed.status).toBe('serve');
    let game = missed;
    for (let frame = 0; frame < 30; frame += 1) game = stepPong(game, 0.05, still);
    expect(game.status).toBe('running');
    expect(game.ball.vx).toBeLessThan(0);
  });

  it('moves the computer paddle no faster than its level allows', () => {
    const game = rally({ x: 300, y: 10, vx: 200, vy: 0 }, { ai: PONG_HEIGHT - 40 });
    const next = stepPong(game, 0.05, still, 'easy');
    expect(game.ai - next.ai).toBeCloseTo(pongLevels.easy.speed * 0.05, 3);
    expect(AI_X).toBeLessThan(PONG_WIDTH);
  });

  it('ends the match at the target score', () => {
    const final = stepPong(
      rally({ x: PONG_WIDTH - 3, y: 20, vx: 400, vy: 0 }, { ai: 280, score: { player: PONG_TARGET - 1, ai: 3 } }),
      0.05,
      still
    );
    expect(final.status).toBe('over');
    expect(final.winner).toBe('player');
    expect(stepPong(final, 0.05, still)).toBe(final);
  });
});
