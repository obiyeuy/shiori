export function focusSearchShortcut(event: KeyboardEvent, input: HTMLInputElement | undefined): void {
  if (
    !input ||
    event.key !== '/' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    !window.matchMedia('(min-width: 761px)').matches
  )
    return;
  const target = event.target;
  if (
    target instanceof Element &&
    target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], dialog'
    )
  )
    return;
  event.preventDefault();
  input.focus();
}
