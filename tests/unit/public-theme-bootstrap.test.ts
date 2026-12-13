import { afterEach, describe, expect, it } from 'vitest';
import { publicThemeScript } from '../../src/lib/components/ui/theme-scripts.js';

// Runs the inline bootstrap like the browser does before first paint.
function run(data: unknown, storage: Record<string, string>) {
  const style = new Map<string, string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: { setProperty: (k: string, v: unknown) => style.set(k, String(v)) }
  };
  const document = { documentElement: root, currentScript: { dataset: { publicTheme: JSON.stringify(data) } } };
  const localStorage = { getItem: (k: string) => storage[k] ?? null };
  new Function('document', 'localStorage', publicThemeScript)(document, localStorage);
  return { color: root.dataset.color, theme: root.dataset.theme, hue: style.get('--palette-hue') };
}

const site = { accent: 'purple', hue: 262, mode: 'system', packs: { night: { accent: 'blue', hue: 205 } } };

describe('public theme bootstrap', () => {
  afterEach(() => undefined);

  it('applies the visitor-selected pack before first paint', () => {
    expect(run(site, { 'public-theme-pack': 'night' })).toEqual({ color: 'blue', theme: 'system', hue: '205' });
  });

  it('keeps an explicit hue and theme override above the pack', () => {
    expect(run(site, { 'public-theme-pack': 'night', 'color-hue': '30', theme: 'dark' })).toEqual({
      color: 'blue',
      theme: 'dark',
      hue: '30'
    });
  });

  it('ignores unknown packs and falls back to the site default', () => {
    expect(run(site, { 'public-theme-pack': 'missing' })).toEqual({ color: 'purple', theme: 'system', hue: '262' });
  });
});
