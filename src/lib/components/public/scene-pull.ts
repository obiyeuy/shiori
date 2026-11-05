export const SCENE_PULL_MAX = 112;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function resistedPull(rawDistance: number): number {
  if (!Number.isFinite(rawDistance)) return 0;
  return SCENE_PULL_MAX * (1 - Math.exp(-Math.max(0, rawDistance - 8) / 170));
}

export function scenePullState(distance: number) {
  const bounded = Number.isFinite(distance) ? Math.min(Math.max(distance, 0), SCENE_PULL_MAX) : 0;
  const progress = bounded / SCENE_PULL_MAX;
  return {
    distance: bounded,
    progress,
    imageScale: 1.08 - progress * 0.08,
    copyOpacity: 1 - clamp(progress / 0.52),
    noteOpacity: clamp((progress - 0.26) / 0.54),
    copyShift: -progress * 18,
    waveShift: progress * 12,
    shadeOpacity: 1 - progress * 0.2
  };
}

type GestureOptions = { enabled: boolean; onChange: (distance: number, direct: boolean) => void };

/** Own downward overscroll from the public page while already at the top. */
export function sceneGesture(node: HTMLElement, options: GestureOptions) {
  const win = node.ownerDocument.defaultView!;
  let start: { x: number; y: number; id: number | null } | null = null;
  let distance = 0;
  let wheelDistance = 0;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  const allowed = () =>
    options.enabled &&
    win.scrollY <= 1 &&
    node.ownerDocument.documentElement.dataset.motion !== 'reduced' &&
    !win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const interactive = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('button,input,select,textarea,[contenteditable]');
  const change = (next: number, direct: boolean) => {
    distance = next;
    options.onChange(next, direct);
  };
  const reset = () => {
    clearTimeout(settleTimer);
    start = null;
    wheelDistance = 0;
    change(0, false);
  };
  const release = () => {
    start = null;
    wheelDistance = 0;
    // A deliberate pull leaves a short reading beat before returning.
    options.onChange(distance, false);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(reset, distance > SCENE_PULL_MAX * 0.55 ? 720 : 0);
  };
  const begin = (x: number, y: number, id: number | null, target: EventTarget | null) => {
    if (!allowed() || interactive(target)) return false;
    clearTimeout(settleTimer);
    wheelDistance = 0;
    start = { x, y, id };
    return true;
  };
  const move = (x: number, y: number, event: Event) => {
    if (!start) return;
    if (!allowed()) {
      reset();
      return;
    }
    const dx = x - start.x,
      dy = y - start.y;
    if (dy < -8 || Math.abs(dx) > Math.max(12, Math.abs(dy))) {
      reset();
      return;
    }
    if (dy <= 8) return;
    if (event.cancelable) event.preventDefault();
    change(resistedPull(dy), true);
  };
  const down = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0) return;
    begin(event.clientX, event.clientY, event.pointerId, event.target);
  };
  const pointerMove = (event: PointerEvent) => {
    if (start?.id === event.pointerId) move(event.clientX, event.clientY, event);
  };
  const up = (event: PointerEvent) => {
    if (start?.id !== event.pointerId) return;
    release();
  };
  const touchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      reset();
      return;
    }
    const touch = event.touches[0];
    begin(touch.clientX, touch.clientY, null, event.target);
  };
  const touchMove = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      reset();
      return;
    }
    const touch = event.touches[0];
    move(touch.clientX, touch.clientY, event);
  };
  const touchEnd = () => {
    if (start?.id === null) release();
  };
  const wheel = (event: WheelEvent) => {
    if (
      !allowed() ||
      event.ctrlKey ||
      event.deltaY >= 0 ||
      Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
      interactive(event.target)
    )
      return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? win.innerHeight : 1;
    wheelDistance = Math.min(560, wheelDistance + Math.abs(event.deltaY) * unit);
    if (event.cancelable) event.preventDefault();
    change(resistedPull(wheelDistance), true);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(release, 180);
  };
  const scrolled = () => {
    if (win.scrollY > 1 && distance > 0) reset();
  };
  node.addEventListener('pointerdown', down);
  node.addEventListener('pointermove', pointerMove);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', reset);
  node.addEventListener('touchstart', touchStart, { passive: true });
  node.addEventListener('touchmove', touchMove, { passive: false });
  node.addEventListener('touchend', touchEnd);
  node.addEventListener('touchcancel', reset);
  node.addEventListener('wheel', wheel, { passive: false });
  win.addEventListener('scroll', scrolled, { passive: true });
  win.addEventListener('blur', reset);
  return {
    update(next: GestureOptions) {
      options = next;
      if (!options.enabled) reset();
    },
    destroy() {
      clearTimeout(settleTimer);
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', pointerMove);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', reset);
      node.removeEventListener('touchstart', touchStart);
      node.removeEventListener('touchmove', touchMove);
      node.removeEventListener('touchend', touchEnd);
      node.removeEventListener('touchcancel', reset);
      node.removeEventListener('wheel', wheel);
      win.removeEventListener('scroll', scrolled);
      win.removeEventListener('blur', reset);
    }
  };
}
