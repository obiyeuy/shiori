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

// Theme images are rendered for anonymous visitors and interpolated into CSS `url("…")`, so only
// public locations are allowed and characters that could end the url()/attribute are rejected.
const UNSAFE_URL_CHARS = /[\s"'<>()\\\u0000-\u001f\u007f]/;
const PRIVATE_PATH_PATTERN =
  /^\/(?:workspace|login|logout|auth|preview|api|media\/private|clippings|clippings-assets)(?:\/|$)/i;

export function isSafeThemeImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || UNSAFE_URL_CHARS.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    try {
      const rawPath = decodeURIComponent(trimmed.split(/[?#]/, 1)[0]);
      if (/[\\\u0000-\u001f\u007f%]/.test(rawPath) || rawPath.split('/').includes('..')) return false;
      const url = new URL(trimmed, 'https://local.invalid');
      const decoded = decodeURIComponent(url.pathname);
      if (
        url.origin !== 'https://local.invalid' ||
        /[\\\u0000-\u001f\u007f%]/.test(decoded) ||
        decoded.split('/').includes('..')
      )
        return false;
      return decoded.startsWith('/images/') || decoded.startsWith('/content-assets/');
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isSafeExternalLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/[\s\\\u0000-\u001f\u007f]/.test(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return false;
    try {
      const url = new URL(trimmed, 'https://local.invalid');
      const decoded = decodeURIComponent(url.pathname);
      return (
        url.origin === 'https://local.invalid' &&
        !/[\\\u0000-\u001f\u007f%]/.test(decoded) &&
        !PRIVATE_PATH_PATTERN.test(decoded)
      );
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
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

// Built-in artwork has pre-generated WebP variants (scripts/optimize-theme-images.mjs). Map an
// original `/images/<name>.<ext>` URL to the smallest variant that still covers `width` CSS px at
// 2x density; anything else (custom uploads, external URLs) is returned unchanged.
const OPTIMIZED_SCENES = new Set([
  'makeine-img_visual03',
  'makeine-img_visual04',
  'makeine-img_visual05',
  'makeine-img_visual07',
  'makeine-img_visual08',
  'makeine-img_visual09',
  'makeine-kv_visual06',
  'chihiro-night',
  'chihiro-journey',
  'chihiro-farewell'
]);
const SCENE_WIDTHS = [360, 800, 1600] as const;
const AVATAR_SIZES = [96, 192] as const;

function builtinName(url: string): string | null {
  const match = /^\/images\/([a-z0-9_-]+)\.(?:jpe?g|png|webp)$/i.exec(url);
  return match ? match[1] : null;
}

export function optimizedImage(url: string, width: number): string {
  const name = builtinName(url);
  if (!name) return url;
  if (name === 'makeine-anna') {
    const size = AVATAR_SIZES.find((s) => s >= width * 2) ?? AVATAR_SIZES[AVATAR_SIZES.length - 1];
    return `/images/opt/${name}-${size}.webp`;
  }
  if (!OPTIMIZED_SCENES.has(name)) return url;
  const size = SCENE_WIDTHS.find((s) => s >= width * 2) ?? SCENE_WIDTHS[SCENE_WIDTHS.length - 1];
  return `/images/opt/${name}-${size}.webp`;
}

/** `srcset` for a built-in scene image, or null when the URL has no generated variants. */
export function optimizedSrcset(url: string): string | null {
  const name = builtinName(url);
  if (!name || !OPTIMIZED_SCENES.has(name)) return null;
  return SCENE_WIDTHS.map((w) => `/images/opt/${name}-${w}.webp ${w}w`).join(', ');
}
