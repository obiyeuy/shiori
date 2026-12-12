import {
  WORKSPACE_BACKDROP_STORAGE_KEY,
  WORKSPACE_THEME_STORAGE_KEY,
  resolveThemePack,
  type ThemePack,
  type WorkspaceBackdropStrength
} from '$lib/theme/packs';
import {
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

export type WorkspaceThemeStudio = {
  packs?: ThemePack[];
  activeWorkspaceThemeId?: string;
  workspaceBackdrop?: WorkspaceBackdropStrength;
};

const BACKDROP_STRENGTHS: WorkspaceBackdropStrength[] = ['vivid', 'soft', 'minimal'];

/**
 * Owner display preferences for the workspace shell, shared by the sidebar, the theme dialog and the
 * command bar. Theme packs come from a getter so the instance follows refreshed layout data.
 */
export class WorkspacePreferences {
  theme = $state<string>('system');
  hue = $state(262);
  fontSize = $state<string>('normal');
  backdropStrength = $state<WorkspaceBackdropStrength>('soft');
  activePackId = $state('makeine-summer');

  readonly #packs: () => ThemePack[];
  readonly activePack = $derived.by(() => resolveThemePack(this.#packs(), this.activePackId));
  readonly currentTheme = $derived(THEME_OPTIONS[optionIndex(THEME_OPTIONS, this.theme)]);
  readonly themeHint = $derived(
    '当前：' +
      this.currentTheme.label +
      '；点击切换为' +
      THEME_OPTIONS[(optionIndex(THEME_OPTIONS, this.theme) + 1) % THEME_OPTIONS.length].label
  );

  constructor(packs: () => ThemePack[]) {
    this.#packs = packs;
  }

  get packs() {
    return this.#packs();
  }

  setTheme(value: string) {
    this.theme = value;
    applyTheme(value);
  }

  cycleTheme() {
    this.setTheme(THEME_OPTIONS[(optionIndex(THEME_OPTIONS, this.theme) + 1) % THEME_OPTIONS.length].value);
  }

  setFontSize(value: string) {
    this.fontSize = value;
    applyFontSize(value);
  }

  setHue(value: number, persist = true) {
    this.hue = value;
    applyHue(value, persist);
  }

  setBackdropStrength(value: WorkspaceBackdropStrength) {
    this.backdropStrength = value;
    document.documentElement.dataset.workspaceBackdrop = value;
    storeItem(WORKSPACE_BACKDROP_STORAGE_KEY, value);
  }

  /** The pack's hue wins over an earlier manual hue; the slider can still override it afterwards. */
  selectPack(pack: ThemePack) {
    this.activePackId = pack.id;
    this.hue = pack.hue;
    applyThemePack(pack, WORKSPACE_THEME_STORAGE_KEY);
  }

  /** Applies server defaults, then saved owner choices (runs once on mount). */
  hydrate(studio: WorkspaceThemeStudio | undefined) {
    const root = document.documentElement;
    this.activePackId = studio?.activeWorkspaceThemeId ?? 'makeine-summer';
    this.backdropStrength = studio?.workspaceBackdrop ?? 'soft';
    try {
      const packs = this.#packs();
      const savedPack = localStorage.getItem(WORKSPACE_THEME_STORAGE_KEY);
      if (savedPack && packs.some((pack) => pack.id === savedPack)) this.activePackId = savedPack;
      const resolved = resolveThemePack(packs, this.activePackId);
      root.dataset.color = resolved.accent;

      // Saved user choices win; otherwise the active pack supplies hue and light/dark mode.
      const savedTheme = localStorage.getItem('theme');
      this.theme = savedTheme && isThemeMode(savedTheme) ? savedTheme : resolved.mode;
      root.dataset.theme = this.theme;
      const savedHue = localStorage.getItem('color-hue');
      this.setHue(savedHue && Number.isFinite(Number(savedHue)) ? Number(savedHue) : resolved.hue, false);
      const savedFont = localStorage.getItem('font-size');
      if (savedFont && isFontSize(savedFont)) this.fontSize = savedFont;
      const savedBackdrop = localStorage.getItem(WORKSPACE_BACKDROP_STORAGE_KEY);
      if (savedBackdrop && BACKDROP_STRENGTHS.includes(savedBackdrop as WorkspaceBackdropStrength)) {
        this.backdropStrength = savedBackdrop as WorkspaceBackdropStrength;
      }
      root.dataset.workspaceBackdrop = this.backdropStrength;
    } catch {
      /* optional */
    }
  }
}
