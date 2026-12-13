import { describe, expect, it } from 'vitest';
import { scenePullState, resistedPull, SCENE_PULL_MAX } from '../../../src/lib/components/public/scene-pull';

describe('quiet scene reveal', () => {
  it('starts with the original image and no competing message', () => {
    const state = scenePullState(0);
    expect(state.imageScale).toBe(1.08);
    expect(state.copyOpacity).toBe(1);
    expect(state.noteOpacity).toBe(0);
  });
  it('pulls the camera back instead of enlarging the face', () => {
    const middle = scenePullState(SCENE_PULL_MAX / 2);
    const full = scenePullState(SCENE_PULL_MAX);
    expect(middle.imageScale).toBeLessThan(1.08);
    expect(full.imageScale).toBeGreaterThanOrEqual(1);
    expect(full.copyOpacity).toBe(0);
    expect(full.noteOpacity).toBe(1);
  });
  it('keeps a dead zone and increasing resistance so long pulls stay bounded', () => {
    expect(resistedPull(6)).toBe(0);
    const first = resistedPull(80);
    const second = resistedPull(160);
    const third = resistedPull(240);
    expect(second).toBeGreaterThan(first);
    expect(third - second).toBeLessThan(second - first);
    expect(resistedPull(10000)).toBeLessThanOrEqual(SCENE_PULL_MAX);
  });
  it('ignores upward movement and invalid distance', () => {
    expect(scenePullState(-20)).toEqual(scenePullState(0));
    expect(scenePullState(Number.NaN)).toEqual(scenePullState(0));
    expect(scenePullState(999)).toEqual(scenePullState(SCENE_PULL_MAX));
  });
});

// EventTarget exercises the real gesture controller without a browser or database.
import { afterEach, vi } from 'vitest';
import { sceneGesture } from '../../../src/lib/components/public/scene-pull';
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function surface() {
  class Surface extends EventTarget {
    closest() {
      return null;
    }
    setPointerCapture() {}
    hasPointerCapture() {
      return false;
    }
    releasePointerCapture() {}
  }
  vi.stubGlobal('Element', Surface);
  const win = Object.assign(new EventTarget(), {
    scrollY: 0,
    innerHeight: 800,
    matchMedia: () => ({ matches: false })
  });
  const node = Object.assign(new Surface(), { ownerDocument: { defaultView: win, documentElement: { dataset: {} } } });
  const changes: { distance: number; direct: boolean }[] = [];
  const controller = sceneGesture(node as unknown as HTMLElement, {
    enabled: true,
    onChange: (distance, direct) => changes.push({ distance, direct })
  });
  function emit(type: string, props: Record<string, unknown>) {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries(props)) Object.defineProperty(event, key, { value });
    node.dispatchEvent(event);
    return event;
  }
  return { win, changes, controller, emit };
}
describe('scene gesture controller', () => {
  it('accumulates trackpad motion and returns after the reading pause', () => {
    vi.useFakeTimers();
    const s = surface();
    s.emit('wheel', { deltaX: 0, deltaY: -120, deltaMode: 0, ctrlKey: false });
    const first = s.changes.at(-1)!.distance;
    s.emit('wheel', { deltaX: 0, deltaY: -120, deltaMode: 0, ctrlKey: false });
    expect(s.changes.at(-1)!.distance).toBeGreaterThan(first);
    vi.advanceTimersByTime(180);
    expect(s.changes.at(-1)!.distance).toBeGreaterThan(0);
    vi.advanceTimersByTime(900);
    expect(s.changes.at(-1)!.distance).toBe(0);
    s.controller.destroy();
  });
  it('does not intercept reading, pinch zoom or horizontal gestures', () => {
    const s = surface();
    s.win.scrollY = 100;
    expect(s.emit('wheel', { deltaX: 0, deltaY: -120, deltaMode: 0, ctrlKey: false }).defaultPrevented).toBe(false);
    s.win.scrollY = 0;
    expect(s.emit('wheel', { deltaX: 0, deltaY: -120, deltaMode: 0, ctrlKey: true }).defaultPrevented).toBe(false);
    expect(s.emit('wheel', { deltaX: 200, deltaY: -30, deltaMode: 0, ctrlKey: false }).defaultPrevented).toBe(false);
    expect(s.changes).toHaveLength(0);
    s.controller.destroy();
  });
  it('owns a downward touch only after the dead zone and resets cancelled gestures', () => {
    const s = surface();
    s.emit('touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
    expect(s.emit('touchmove', { touches: [{ clientX: 100, clientY: 105 }] }).defaultPrevented).toBe(false);
    expect(s.emit('touchmove', { touches: [{ clientX: 100, clientY: 200 }] }).defaultPrevented).toBe(true);
    expect(s.changes.at(-1)!.distance).toBeGreaterThan(0);
    s.emit('touchcancel', {});
    expect(s.changes.at(-1)!.distance).toBe(0);
    s.controller.destroy();
  });
  it('keeps ordinary pointer clicks available until a pull is confirmed', () => {
    const s = surface();
    expect(
      s.emit('pointerdown', {
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        clientX: 100,
        clientY: 100,
        pointerId: 1
      }).defaultPrevented
    ).toBe(false);
    expect(
      s.emit('pointermove', {
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        clientX: 100,
        clientY: 104,
        pointerId: 1
      }).defaultPrevented
    ).toBe(false);
    expect(
      s.emit('pointermove', {
        pointerType: 'mouse',
        isPrimary: true,
        button: 0,
        clientX: 100,
        clientY: 160,
        pointerId: 1
      }).defaultPrevented
    ).toBe(true);
    expect(s.changes.at(-1)!.distance).toBeGreaterThan(0);
    s.emit('pointerup', { pointerId: 1 });
    s.controller.destroy();
  });
});
