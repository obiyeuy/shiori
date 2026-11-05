import { afterEach, expect, it, vi } from 'vitest';
import { dismissOnLeave } from '../../../src/lib/components/public/dismiss-on-leave';
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it('delays closing, cancels on return, ignores touch and dragging, and cleans up', () => {
  vi.useFakeTimers();
  const doc = new EventTarget();
  vi.stubGlobal('document', doc);
  const node = {} as HTMLElement;
  const close = vi.fn();
  const action = dismissOnLeave(node, { open: true, close });
  const move = (inside = false, type = 'mouse', buttons = 0) => {
    const e = new Event('pointermove');
    Object.assign(e, { pointerType: type, buttons, composedPath: () => (inside ? [node] : []) });
    doc.dispatchEvent(e);
  };
  move();
  vi.advanceTimersByTime(100);
  move(true);
  vi.advanceTimersByTime(300);
  expect(close).not.toHaveBeenCalled();
  move(false, 'touch');
  move(false, 'mouse', 1);
  vi.advanceTimersByTime(300);
  expect(close).not.toHaveBeenCalled();
  move();
  vi.advanceTimersByTime(220);
  expect(close).toHaveBeenCalledTimes(1);
  move();
  action.destroy();
  vi.advanceTimersByTime(300);
  expect(close).toHaveBeenCalledTimes(1);
});
it('preserves keyboard use and dismisses on outside touch', () => {
  vi.useFakeTimers();
  const doc = new EventTarget();
  vi.stubGlobal('document', doc);
  const close = vi.fn();
  const action = dismissOnLeave({} as HTMLElement, { open: true, close });
  doc.dispatchEvent(new Event('keydown'));
  doc.dispatchEvent(new Event('pointermove'));
  vi.advanceTimersByTime(300);
  expect(close).not.toHaveBeenCalled();
  doc.dispatchEvent(new Event('pointerdown'));
  expect(close).toHaveBeenCalledTimes(1);
  action.destroy();
});
