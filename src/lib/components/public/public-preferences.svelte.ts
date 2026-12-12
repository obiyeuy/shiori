import {
  PUBLIC_THEME_STORAGE_KEY,
  resolveThemePack,
  type ThemeAccent,
  type ThemeMode,
  type ThemePack
} from '$lib/theme/packs';
import {
  FONT_OPTIONS,
  THEME_OPTIONS,
  applyFontSize,
  applyHue,
  applyTheme,
  applyThemePack,
  isFontSize,
  isThemeMode,
  optionIndex,
  storeItem
} from '$lib/theme/display-preferences';

export type PublicTheme = {
  accent: ThemeAccent;
  hue: number;
  mode: ThemeMode;
  sceneBackground: boolean;
};

export const DEFAULT_PUBLIC_THEME: PublicTheme = { accent: 'purple', hue: 275, mode: 'system', sceneBackground: true };

/**
 * Visitor display preferences for the public site shell. One instance is created per layout and shared
 * with the header and theme popover so every control reads and writes the same reactive state.
 */
export class PublicPreferences {
  theme = $state<string>('system');
  hue = $state(275);
  fontSize = $state<string>('normal');
  backdrop = $state(true);
  selectedPackId = $state<string | null>(null);

  readonly currentTheme = $derived(THEME_OPTIONS[optionIndex(THEME_OPTIONS, this.theme)]);
  readonly nextTheme = $derived(THEME_OPTIONS[(optionIndex(THEME_OPTIONS, this.theme) + 1) % THEME_OPTIONS.length]);
  readonly themeHint = $derived('当前：' + this.currentTheme.label + '；点击切换为' + this.nextTheme.label);
  readonly nextFont = $derived(FONT_OPTIONS[(optionIndex(FONT_OPTIONS, this.fontSize) + 1) % FONT_OPTIONS.length]);
  readonly fontHint = $derived(
    '字号：' + FONT_OPTIONS[optionIndex(FONT_OPTIONS, this.fontSize)].label + '；点击切换为' + this.nextFont.label
  );

  setTheme(value: string, persist = true) {
    this.theme = value;
    applyTheme(value, persist);
  }

  setHue(value: number, persist = true) {
    this.hue = value;
    applyHue(value, persist);
  }

  setFontSize(value: string) {
    this.fontSize = value;
    applyFontSize(value);
  }

  cycleTheme() {
    this.setTheme(this.nextTheme.value);
  }

  cycleFont() {
    this.setFontSize(this.nextFont.value);
  }

  selectPack(pack: ThemePack) {
    this.selectedPackId = pack.id;
    this.hue = pack.hue;
    applyThemePack(pack, PUBLIC_THEME_STORAGE_KEY);
  }

  /** Applies the site defaults, then any saved visitor overrides (runs once on mount). */
  hydrate(publicTheme: PublicTheme, packs: ThemePack[], allowVisitorSwitch: boolean) {
    const root = document.documentElement;
    try {
      this.setTheme(publicTheme.mode, false);
      this.setHue(publicTheme.hue, false);
      this.backdrop = publicTheme.sceneBackground;
      root.dataset.color = publicTheme.accent;
      root.dataset.sceneBackground = String(this.backdrop);
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme && isThemeMode(savedTheme)) this.setTheme(savedTheme);
      const savedBackdrop = localStorage.getItem('scene-background');
      if (savedBackdrop !== null) this.backdrop = savedBackdrop !== 'false';
      root.dataset.sceneBackground = String(this.backdrop);
      if (localStorage.getItem('motion') === 'reduced') {
        root.dataset.motion = 'reduced';
        storeItem('motion', 'reduced');
      }
      const savedHue = localStorage.getItem('color-hue');
      if (savedHue && Number.isFinite(Number(savedHue))) this.setHue(Number(savedHue));
      if (allowVisitorSwitch) {
        const savedPack = localStorage.getItem(PUBLIC_THEME_STORAGE_KEY);
        if (savedPack && packs.some((pack) => pack.id === savedPack)) {
          this.selectedPackId = savedPack;
          const pack = resolveThemePack(packs, savedPack);
          root.dataset.color = pack.accent;
          if (savedHue === null) this.setHue(pack.hue, false);
        }
      }
      const savedFont = localStorage.getItem('font-size');
      const oldScale = localStorage.getItem('font-scale-version') !== '2';
      if (savedFont && isFontSize(savedFont))
        this.setFontSize(oldScale && savedFont === 'large' ? 'normal' : savedFont);
    } catch {
      /* optional */
    }
  }
}
