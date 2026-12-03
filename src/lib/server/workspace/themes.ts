import type { Pool } from 'pg';
import { z } from 'zod';
import {
  DEFAULT_THEME_STUDIO_CONFIG,
  isSafeExternalLink,
  isSafeThemeImageUrl,
  mergeThemePacks,
  resolveThemePack,
  type ThemePack,
  type ThemeStudioConfig
} from '../../theme/packs.js';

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
  source: z
    .string()
    .trim()
    .max(500)
    .refine(isSafeExternalLink, '来源链接仅支持 HTTP(S) 或站内路径')
    .optional(),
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

export function parseThemeStudioConfig(value: unknown): ThemeStudioConfig {
  const parsed = themeStudioConfigSchema.safeParse(value);
  if (!parsed.success) return DEFAULT_THEME_STUDIO_CONFIG;
  return parsed.data;
}

export async function readThemeStudio(pool: Pool): Promise<{
  config: ThemeStudioConfig;
  packs: ThemePack[];
  activePublicPack: ThemePack;
  activeWorkspacePack: ThemePack;
}> {
  let raw: unknown;
  try {
    raw = (await pool.query("SELECT value FROM site_settings WHERE key='theme_studio'")).rows[0]?.value;
  } catch {
    raw = undefined;
  }
  const config = parseThemeStudioConfig(raw);
  const packs = mergeThemePacks(config.customPacks);
  return {
    config,
    packs,
    activePublicPack: resolveThemePack(packs, config.activePublicThemeId),
    activeWorkspacePack: resolveThemePack(packs, config.activeWorkspaceThemeId)
  };
}

export async function saveThemeStudio(pool: Pool, input: ThemeStudioConfig): Promise<ThemeStudioConfig> {
  const value = themeStudioConfigSchema.parse(input);
  await pool.query(
    "INSERT INTO site_settings(key,value) VALUES('theme_studio',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [JSON.stringify(value)]
  );
  return value;
}
