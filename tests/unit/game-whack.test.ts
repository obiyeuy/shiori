import { describe, expect, it } from 'vitest';
import { WHACK_SECONDS, createWhack, startWhack, stepWhack, whackHole } from '../../src/lib/games/whack';

describe('pop-up moles rules', () => {
  it('pops moles up over time once started', () => {
    const ready = createWhack();
    expect(stepWhack(ready, 1)).toBe(ready);
    let game = startWhack(ready);
    for (let frame = 0; frame < 10; frame += 1) game = stepWhack(game, 0.1, () => 0.5);
    expect(game.moles.length).toBeGreaterThan(0);
    expect(game.time).toBeCloseTo(WHACK_SECONDS - 1, 5);
  });

  it('scores a hit once, with gold moles worth more', () => {
    const game = {
      ...startWhack(createWhack()),
      moles: [
        { id: 1, hole: 2, kind: 'normal' as const, up: 1, hit: false },
        { id: 2, hole: 6, kind: 'gold' as const, up: 1, hit: false }
      ]
    };
    const first = whackHole(game, 2);
    expect(first.score).toBe(10);
    expect(whackHole(first, 2)).toBe(first);
    expect(whackHole(first, 6).score).toBe(40);
    expect(whackHole(first, 4).combo).toBe(0);
  });

  it('counts moles that escape and finishes when time runs out', () => {
    const game = {
      ...startWhack(createWhack()),
      moles: [{ id: 1, hole: 0, kind: 'normal' as const, up: 0.05, hit: false }],
      combo: 3,
      spawnIn: 99
    };
    const escaped = stepWhack(game, 0.1);
    expect(escaped.escaped).toBe(1);
    expect(escaped.combo).toBe(0);
    let finished = escaped;
    for (let frame = 0; frame < 400 && finished.status === 'running'; frame += 1)
      finished = stepWhack(finished, 0.1, () => 0.3);
    expect(finished.status).toBe('over');
    expect(finished.time).toBe(0);
    expect(whackHole(finished, 0)).toBe(finished);
  });
});
