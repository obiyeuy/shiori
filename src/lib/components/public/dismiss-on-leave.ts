/** Shared dismissal for non-modal public popovers and their trigger region. */
export function dismissOnLeave(node: HTMLElement, options: { open: boolean; close: () => void }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let keyboard = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const inside = (event: Event) => event.composedPath().includes(node);
  const move = (event: Event) => {
    const pointer = event as PointerEvent;
    if (!options.open || pointer.pointerType === 'touch' || pointer.buttons || keyboard) return;
    if (inside(event)) cancel();
    else if (!timer)
      timer = setTimeout(() => {
        timer = undefined;
        options.close();
      }, 220);
  };
  const down = (event: Event) => {
    keyboard = false;
    cancel();
    if (options.open && !inside(event)) options.close();
  };
  const key = () => {
    keyboard = true;
    cancel();
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerdown', down);
  document.addEventListener('keydown', key);
  return {
    update(value: typeof options) {
      options = value;
      if (!value.open) cancel();
    },
    destroy() {
      cancel();
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    }
  };
}
