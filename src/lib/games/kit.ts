/** Helpers shared by the standalone game pages and engines. Browser storage is always optional. */

export type Direction = 'up' | 'down' | 'left' | 'right';

export const directionDelta: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

export const keyDirections: Record<string, Direction> = {
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right'
};

export function loadNumber(key: string, fallback = 0) {
  try {
    const stored = localStorage.getItem(key);
    const value = Number(stored);
    return stored !== null && Number.isFinite(value) && value >= 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

export function saveNumber(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* records are optional */
  }
}

export function loadJson<T>(key: string, guard: (value: unknown) => value is T): T | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return guard(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* saves are optional */
  }
}

/** Keys typed into form fields or combined with modifiers never drive a game. */
export function ignoredKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return true;
  return (
    event.target instanceof HTMLElement && !!event.target.closest('input,textarea,select,[contenteditable="true"]')
  );
}

export function swipeDirection(dx: number, dy: number, threshold = 24): Direction | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

/** Runs `step` on every animation frame with the elapsed seconds (capped) and returns a stop function. */
export function startLoop(step: (elapsed: number) => void) {
  let frame = 0;
  let last = 0;
  const tick = (time: number) => {
    const elapsed = last ? Math.min(0.1, (time - last) / 1000) : 0;
    last = time;
    step(elapsed);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

/** Win/loss/draw counts kept in localStorage by the board games. */
export type Tally = { win: number; loss: number; draw: number };

export function isTally(value: unknown): value is Tally {
  const tally = value as Partial<Tally> | null;
  return (
    !!tally &&
    typeof tally === 'object' &&
    [tally.win, tally.loss, tally.draw].every((count) => Number.isInteger(count) && (count as number) >= 0)
  );
}

/**
 * Scrolls a game cabinet fully into view when play starts. Arrow keys, space and touch controls
 * cannot scroll the page during play, so a half-visible board would otherwise stay cut off.
 */
export function revealGame(element: HTMLElement | undefined) {
  if (!element) return;
  const box = element.getBoundingClientRect();
  if (box.top >= 0 && box.bottom <= innerHeight) return;
  const still =
    matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced';
  element.scrollIntoView({ block: box.height > innerHeight ? 'start' : 'center', behavior: still ? 'auto' : 'smooth' });
}

export function formatClock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export function shuffle<T>(items: T[], random: () => number = Math.random) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
