/**
 * Attaches an `error` event listener on client mount instead of emitting an SSR
 * inline `onerror="this.__e=event"` attribute (which strict CSP without
 * `'unsafe-hashes'` blocks). For `<img>` elements that already failed prior to
 * hydration, invokes the callback on the next microtask.
 */
export function onElementError(node: HTMLElement, handler: () => void) {
  let current = handler;
  const listener = () => current();
  node.addEventListener('error', listener);
  if (node instanceof HTMLImageElement && node.complete && node.naturalWidth === 0) {
    queueMicrotask(() => {
      if (node.complete && node.naturalWidth === 0) current();
    });
  }
  return {
    update(next: () => void) {
      current = next;
    },
    destroy() {
      node.removeEventListener('error', listener);
    }
  };
}
