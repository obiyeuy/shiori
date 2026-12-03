import { createRawSnippet, flushSync, mount, unmount, type Component, type Snippet } from 'svelte';

const mounted: { instance: Record<string, unknown>; target: HTMLElement }[] = [];

/** Mount a component into the document and flush its first render. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function render<Props extends Record<string, any>>(component: Component<Props>, props: Props): HTMLElement {
  const target = document.createElement('div');
  document.body.append(target);
  const instance = mount(component, { target, props });
  flushSync();
  mounted.push({ instance, target });
  return target;
}

export function cleanup() {
  for (const { instance, target } of mounted.splice(0)) {
    unmount(instance);
    target.remove();
  }
}

/** A snippet that renders fixed markup, for children and other snippet props. */
export function snippet(markup: string): Snippet {
  return createRawSnippet(() => ({ render: () => markup }));
}

/** Visible text with whitespace collapsed. */
export function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function style(node: Element | null, property: string): string {
  if (!node) throw new Error(`No element for ${property}`);
  return getComputedStyle(node).getPropertyValue(property);
}

/** Wait for client effects, timers and fonts that a test depends on. */
export async function settle(ms = 0) {
  flushSync();
  await new Promise((resolve) => setTimeout(resolve, ms));
  flushSync();
}
