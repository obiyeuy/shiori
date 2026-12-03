export type ThemeAccent = 'purple' | 'blue' | 'pink' | 'yellow' | 'graphite';
export type ThemeMode = 'system' | 'light' | 'dark';
export type WorkspaceBackdropStrength = 'vivid' | 'soft' | 'minimal';

export type ThemeImageSlots = {
  heroBanner: string;
  heroBannerMobile?: string;
  avatar: string;
  profileCard: string;
  workspaceBg: string;
  loginHero: string;
  credit?: string;
  source?: string;
  focusX?: number;
  focusY?: number;
};

export type ThemePack = {
  id: string;
  name: string;
  tagline: string;
  builtin?: boolean;
  accent: ThemeAccent;
  hue: number;
  mode: ThemeMode;
  images: ThemeImageSlots;
};

export type ThemeStudioConfig = {
  activePublicThemeId: string;
  activeWorkspaceThemeId: string;
  workspaceBackdrop: WorkspaceBackdropStrength;
  allowVisitorSwitch: boolean;
  customPacks: ThemePack[];
};

export const BUILTIN_THEME_PACKS: ThemePack[] = [
  {
    id: 'makeine-summer',
    name: '夏末蓝调',
    tagline: '清透蓝紫与夏末光影，温润耐看',
    builtin: true,
    accent: 'purple',
    hue: 262,
    mode: 'system',
    images: {
      heroBanner: '/images/makeine-img_visual03.jpg',
      avatar: '/images/makeine-anna.png',
      profileCard: '/images/makeine-img_visual03.jpg',
      workspaceBg: '/images/makeine-img_visual09.jpg',
      loginHero: '/images/makeine-img_visual09.jpg',
      credit: '負けヒロインが多すぎる！',
      source: 'https://makeine-anime.com/',
      focusX: 50,
      focusY: 32
    }
  },
  {
    id: 'makeine-breeze',
    name: '午后晴空',
    tagline: '明快海蓝与盛夏微风，通透明亮',
    builtin: true,
    accent: 'blue',
    hue: 218,
    mode: 'light',
    images: {
      heroBanner: '/images/makeine-img_visual04.jpg',
      avatar: '/images/makeine-anna.png',
      profileCard: '/images/makeine-img_visual05.jpg',
      workspaceBg: '/images/makeine-img_visual07.jpg',
      loginHero: '/images/makeine-img_visual04.jpg',
      credit: '負けヒロインが多すぎる！',
      source: 'https://makeine-anime.com/',
      focusX: 50,
      focusY: 28
    }
  },
  {
    id: 'makeine-amber',
    name: '黄昏余韵',
    tagline: '暖金琥珀与放学后的文艺书桌',
    builtin: true,
    accent: 'yellow',
    hue: 38,
    mode: 'system',
    images: {
      heroBanner: '/images/makeine-img_visual08.jpg',
      avatar: '/images/makeine-anna.png',
      profileCard: '/images/makeine-kv_visual06.jpg',
      workspaceBg: '/images/makeine-img_visual08.jpg',
      loginHero: '/images/makeine-kv_visual06.jpg',
      credit: '負けヒロインが多すぎる！',
      source: 'https://makeine-anime.com/',
      focusX: 50,
      focusY: 30
    }
  },
  {
    id: 'chihiro-night',
    name: '千寻之夜',
    tagline: '静谧青蓝与流光夜色，沉浸专注',
    builtin: true,
    accent: 'blue',
    hue: 205,
    mode: 'dark',
    images: {
      heroBanner: '/images/chihiro-night.webp',
      avatar: '/images/chihiro-farewell.webp',
      profileCard: '/images/chihiro-journey.webp',
      workspaceBg: '/images/chihiro-night.webp',
      loginHero: '/images/chihiro-night.webp',
      credit: '千と千尋の神隠し',
      source: '',
      focusX: 50,
      focusY: 38
    }
  }
];

export const DEFAULT_THEME_STUDIO_CONFIG: ThemeStudioConfig = {
  activePublicThemeId: 'makeine-summer',
  activeWorkspaceThemeId: 'makeine-summer',
  workspaceBackdrop: 'soft',
  allowVisitorSwitch: true,
  customPacks: []
};

export const WORKSPACE_BACKDROP_OPTIONS: {
  value: WorkspaceBackdropStrength;
  label: string;
  description: string;
}[] = [
  { value: 'vivid', label: '灵动氛围', description: '插画清晰柔和，卡片通透毛玻璃' },
  { value: 'soft', label: '轻雾平衡', description: '淡雅二次元光感，兼顾长时间阅读' },
  { value: 'minimal', label: '纯净专注', description: '隐藏背景插画，仅保留细腻渐变底色' }
];

export function isSafeThemeImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/images/') || trimmed.startsWith('/media/public/') || trimmed.startsWith('/media/private/')) {
    return !trimmed.includes('..') && !/[\r\n"'<>]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeExternalLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function mergeThemePacks(customPacks: ThemePack[] = []): ThemePack[] {
  const byId = new Map<string, ThemePack>();
  for (const pack of BUILTIN_THEME_PACKS) {
    byId.set(pack.id, { ...pack, images: { ...pack.images } });
  }
  for (const pack of customPacks) {
    if (!pack || typeof pack.id !== 'string' || !pack.id.trim()) continue;
    const base = byId.get(pack.id);
    byId.set(pack.id, {
      ...pack,
      builtin: base ? true : false,
      images: {
        ...(base?.images ?? BUILTIN_THEME_PACKS[0].images),
        ...pack.images
      }
    });
  }
  return Array.from(byId.values());
}

export function resolveThemePack(packs: ThemePack[], id: string | null | undefined): ThemePack {
  if (id) {
    const found = packs.find((pack) => pack.id === id);
    if (found) return found;
  }
  return packs[0] ?? BUILTIN_THEME_PACKS[0];
}

export const WORKSPACE_THEME_STORAGE_KEY = 'workspace-theme-pack';
export const WORKSPACE_BACKDROP_STORAGE_KEY = 'workspace-backdrop-strength';
export const PUBLIC_THEME_STORAGE_KEY = 'public-theme-pack';
