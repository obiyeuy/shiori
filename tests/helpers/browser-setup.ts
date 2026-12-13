// Setup for the browser test project: SvelteKit runtime modules are replaced with small
// stand-ins, because components are mounted directly rather than through a running app.
import { afterEach, vi } from 'vitest';
import { cleanup } from './render';
import { resetPage } from './app-page.svelte';

vi.mock('$app/state', async () => ({ page: (await import('./app-page.svelte')).page }));
vi.mock('$app/navigation', () => ({
  afterNavigate: () => {},
  beforeNavigate: () => {},
  onNavigate: () => {},
  goto: async () => {},
  invalidate: async () => {},
  invalidateAll: async () => {},
  preloadCode: async () => {},
  preloadData: async () => ({ type: 'loaded', status: 200, data: {} }),
  pushState: () => {},
  replaceState: () => {},
  disableScrollHandling: () => {}
}));
vi.mock('$app/forms', () => ({
  enhance: () => ({ destroy() {} }),
  applyAction: async () => {},
  deserialize: (value: string) => JSON.parse(value)
}));

afterEach(() => {
  cleanup();
  resetPage();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-motion');
  localStorage.clear();
});
