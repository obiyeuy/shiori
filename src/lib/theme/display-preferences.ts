/**
 * Shared display preferences for the public site and the workspace: option lists plus the DOM and
 * localStorage side effects each switch performs. Storage failures (private mode, quotas) are ignored
 * because every preference is optional.
 */

import type { ThemeMode } from './packs';

export type { ThemeMode };
export type FontSize = 'small' | 'normal' | 'large';

export const THEME_OPTIONS: { value: ThemeMode; label: string; icon: string }[] = [
  { value: 'system', label: '跟随系统', icon: 'system' },
  { value: 'light', label: '浅色', icon: 'sun' },
  { value: 'dark', label: '深色', icon: 'moon' }
];

export const FONT_OPTIONS: { value: FontSize; label: string }[] = [
  { value: 'small', label: '小号' },
  { value: 'normal', label: '标准' },
  { value: 'large', label: '大号' }
];

export const isThemeMode = (value: unknown): value is ThemeMode => THEME_OPTIONS.some((item) => item.value === value);
export const isFontSize = (value: unknown): value is FontSize => FONT_OPTIONS.some((item) => item.value === value);

/** Index of `value` in `options`, falling back to the first entry for unknown values. */
export const optionIndex = (options: { value: string }[], value: string) =>
  Math.max(
    0,
    options.findIndex((item) => item.value === value)
  );

export function storeItem(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* optional */
  }
}

export function applyTheme(value: string, persist = true) {
  document.documentElement.dataset.theme = value;
  if (persist) storeItem('theme', value);
}

export function applyHue(value: number, persist = true) {
  document.documentElement.style.setProperty('--palette-hue', String(value));
  if (persist) storeItem('color-hue', String(value));
}

export function applyFontSize(value: string) {
  document.documentElement.dataset.fontSize = value;
  storeItem('font-size', value);
  storeItem('font-scale-version', '2');
}

/** Switches to a theme pack's accent and hue, dropping any manual hue so the pack is not masked later. */
export function applyThemePack(pack: { id: string; accent: string; hue: number }, storageKey: string) {
  document.documentElement.dataset.color = pack.accent;
  applyHue(pack.hue, false);
  try {
    localStorage.removeItem('color-hue');
    localStorage.setItem(storageKey, pack.id);
  } catch {
    /* optional */
  }
}
