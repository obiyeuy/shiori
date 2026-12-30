/** Keep keyboard traversal inside an open modal, including Chromium's document boundary. */
export function trapFocus(node: HTMLDialogElement) {
  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !node.open) return;
    const controls = [
      ...node.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')
    ].filter(
      (element) =>
        element.tabIndex >= 0 && !element.matches(':disabled') && element.checkVisibility({ checkVisibilityCSS: true })
    );
    const first = controls[0],
      last = controls.at(-1),
      active = document.activeElement;
    if (!first) {
      event.preventDefault();
      node.focus();
    } else if (event.shiftKey && (active === first || active === node || !node.contains(active))) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (active === last || active === node || !node.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }
  node.addEventListener('keydown', keydown);
  return { destroy: () => node.removeEventListener('keydown', keydown) };
}
