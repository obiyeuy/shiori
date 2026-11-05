import { describe, expect, it } from 'vitest';
import { createRunner, jumpRunner, stepRunner } from '../../src/lib/games/runner';

describe('moonlit runner', () => {
  it('starts with a jump, lands, and cannot jump again in the air', () => {
    let game = jumpRunner(createRunner());
    expect(game.status).toBe('running');
    game = stepRunner(game, 0.05, () => 0);
    expect(game.playerY).toBeGreaterThan(0);
    expect(jumpRunner(game).velocity).toBe(game.velocity);
    for (let frame = 0; frame < 30; frame++) game = stepRunner(game, 0.05, () => 0);
    expect(game.playerY).toBe(0);
    expect(jumpRunner(game).velocity).toBeGreaterThan(0);
  });
  it('stops on collision but clears the same obstacle during a jump', () => {
    const game = {
      ...createRunner(),
      status: 'running' as const,
      obstacles: [{ x: 90, width: 28, height: 34 }],
      nextSpawn: 10000
    };
    expect(stepRunner(game, 0.016, () => 0).status).toBe('over');
    expect(stepRunner({ ...game, playerY: 60 }, 0.016, () => 0).status).toBe('running');
    expect(game.obstacles[0].x).toBe(90);
  });
  it('freezes ready and finished games and limits long frames', () => {
    const ready = createRunner();
    expect(stepRunner(ready, 1)).toEqual(ready);
    const running = { ...ready, status: 'running' as const };
    expect(stepRunner(running, 10).distance).toBeLessThanOrEqual(15);
    const over = { ...running, status: 'over' as const };
    expect(jumpRunner(over)).toEqual(over);
    expect(stepRunner(over, 0.05)).toEqual(over);
  });
  it('spawns obstacles ahead with enough distance between them', () => {
    const game = stepRunner({ ...createRunner(480), status: 'running', nextSpawn: 0 }, 0.016, () => 0);
    expect(game.obstacles[0].x).toBeGreaterThan(480);
    expect(game.nextSpawn - game.distance).toBeGreaterThanOrEqual(game.speed * 1.25);
  });
});
