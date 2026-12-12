import { writeFile, rename, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { dev } from '$app/environment';
import storedThemeStudio from '../../config/theme-studio.json';
import { publicThemeSchema, readPublicTheme } from './identity.js';
import { z } from 'zod';
import {
  BUILTIN_THEME_PACKS,
  DEFAULT_THEME_STUDIO_CONFIG,
  isSafeExternalLink,
  isSafeThemeImageUrl,
  mergeThemePacks,
  resolveThemePack,
  type ThemePack,
  type ThemeStudioConfig
} from '../../theme/packs.js';

const themeStudioSource: unknown = storedThemeStudio;
const themeStudioData =
  themeStudioSource && typeof themeStudioSource === 'object' ? (themeStudioSource as Record<string, unknown>) : {};

const imageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(1000)
  .refine(isSafeThemeImageUrl, '图片地址仅支持站内图片路径或 HTTPS 链接');

const optionalImageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !v || isSafeThemeImageUrl(v), '图片地址仅支持站内图片路径或 HTTPS 链接')
  .optional();

export const themeImageSlotsSchema = z.object({
  heroBanner: imageUrlSchema,
  heroBannerMobile: optionalImageUrlSchema,
  avatar: imageUrlSchema,
  profileCard: imageUrlSchema,
  workspaceBg: imageUrlSchema,
  loginHero: imageUrlSchema,
  credit: z.string().trim().max(120).optional(),
  source: z.string().trim().max(500).refine(isSafeExternalLink, '来源链接仅支持 HTTP(S) 或站内路径').optional(),
  focusX: z.number().int().min(0).max(100).optional(),
  focusY: z.number().int().min(0).max(100).optional()
});

export const themePackSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, '主题 ID 仅支持小写字母、数字、短横线和下划线'),
  name: z.string().trim().min(1).max(40),
  tagline: z.string().trim().max(120),
  builtin: z.boolean().optional(),
  accent: z.enum(['purple', 'blue', 'pink', 'yellow', 'graphite']),
  hue: z.number().int().min(0).max(360),
  mode: z.enum(['system', 'light', 'dark']),
  images: themeImageSlotsSchema
});

export const themeStudioConfigSchema = z.object({
  activePublicThemeId: z.string().trim().min(1).max(64),
  activeWorkspaceThemeId: z.string().trim().min(1).max(64),
  workspaceBackdrop: z.enum(['vivid', 'soft', 'minimal']),
  allowVisitorSwitch: z.boolean(),
  customPacks: z.array(themePackSchema).max(20)
});

const REQUIRED_IMAGE_SLOTS = ['heroBanner', 'avatar', 'profileCard', 'workspaceBg', 'loginHero'] as const;
const OPTIONAL_IMAGE_SLOTS = ['heroBannerMobile'] as const;

/**
 * Image URL rules may tighten over time (e.g. private media, characters unsafe in CSS url()).
 * Replace only the offending images with the built-in artwork instead of discarding the whole pack.
 */
function repairPackImages(pack: unknown): unknown {
  if (!pack || typeof pack !== 'object') return pack;
  const raw = pack as Record<string, unknown>;
  const images = { ...((raw.images as Record<string, unknown> | undefined) ?? {}) };
  const fallback =
    BUILTIN_THEME_PACKS.find((builtin) => builtin.id === raw.id)?.images ?? BUILTIN_THEME_PACKS[0].images;
  const valid = (value: unknown) => typeof value === 'string' && isSafeThemeImageUrl(value);
  for (const slot of REQUIRED_IMAGE_SLOTS) if (!valid(images[slot])) images[slot] = fallback[slot];
  for (const slot of OPTIONAL_IMAGE_SLOTS) if (images[slot] && !valid(images[slot])) delete images[slot];
  return { ...raw, images };
}

/**
 * Parse stored config field by field. A single invalid pack (e.g. after a schema tightening) must not
 * reset everything, because the next save would then permanently overwrite all custom packs.
 */
export function parseThemeStudioConfig(value: unknown): ThemeStudioConfig {
  const parsed = themeStudioConfigSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  console.warn('[config] Invalid theme studio configuration; using defaults for invalid fields');
  if (!value || typeof value !== 'object') return DEFAULT_THEME_STUDIO_CONFIG;
  const raw = value as Record<string, unknown>;
  const field = <K extends keyof ThemeStudioConfig>(key: K): ThemeStudioConfig[K] => {
    const result = themeStudioConfigSchema.shape[key].safeParse(raw[key]);
    return result.success ? (result.data as ThemeStudioConfig[K]) : DEFAULT_THEME_STUDIO_CONFIG[key];
  };
  const packs = Array.isArray(raw.customPacks) ? raw.customPacks.slice(0, 20) : [];
  const customPacks = packs.flatMap((pack) => {
    const result = themePackSchema.safeParse(pack);
    if (result.success) return [result.data];
    const repaired = themePackSchema.safeParse(repairPackImages(pack));
    return repaired.success ? [repaired.data] : [];
  });
  if (customPacks.length !== packs.length)
    console.warn(`[theme] dropped ${packs.length - customPacks.length} unrecoverable stored theme pack(s)`);
  return {
    activePublicThemeId: field('activePublicThemeId'),
    activeWorkspaceThemeId: field('activeWorkspaceThemeId'),
    workspaceBackdrop: field('workspaceBackdrop'),
    allowVisitorSwitch: field('allowVisitorSwitch'),
    customPacks
  };
}

export function readThemeStudio(value: unknown = themeStudioData.config): {
  config: ThemeStudioConfig;
  packs: ThemePack[];
  activePublicPack: ThemePack;
  activeWorkspacePack: ThemePack;
} {
  const config = parseThemeStudioConfig(value);
  const packs = mergeThemePacks(config.customPacks);
  return {
    config,
    packs,
    activePublicPack: resolveThemePack(packs, config.activePublicThemeId),
    activeWorkspacePack: resolveThemePack(packs, config.activeWorkspaceThemeId)
  };
}

export const themeStudioFileSchema = z
  .object({
    config: themeStudioConfigSchema,
    publicTheme: publicThemeSchema
  })
  .strict();
export function readThemeStudioFile(value: unknown = storedThemeStudio) {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { config: parseThemeStudioConfig(raw.config), publicTheme: readPublicTheme(raw.publicTheme) };
}
async function writeThemeStudioFile(value: z.infer<typeof themeStudioFileSchema>) {
  if (!dev) throw new Error('Theme configuration can only be saved in development');
  const validated = themeStudioFileSchema.parse(value);
  const destination = resolve('src/lib/config/theme-studio.json');
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(validated, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await rename(temporary, destination);
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}
export async function saveThemeStudio(input: ThemeStudioConfig): Promise<ThemeStudioConfig> {
  const value = themeStudioConfigSchema.parse(input);
  const before = readThemeStudioFile();
  const pack = resolveThemePack(mergeThemePacks(value.customPacks), value.activePublicThemeId);
  const oldPack = resolveThemePack(mergeThemePacks(before.config.customPacks), before.config.activePublicThemeId);
  const paletteChanged =
    oldPack.id !== pack.id || oldPack.accent !== pack.accent || oldPack.hue !== pack.hue || oldPack.mode !== pack.mode;
  const publicTheme = paletteChanged
    ? { ...before.publicTheme, accent: pack.accent, hue: pack.hue, mode: pack.mode }
    : before.publicTheme;
  await writeThemeStudioFile({ config: value, publicTheme });
  return value;
}
export async function savePublicTheme(input: unknown) {
  const publicTheme = publicThemeSchema.parse(input);
  await writeThemeStudioFile({ config: readThemeStudioFile().config, publicTheme });
  return publicTheme;
}
