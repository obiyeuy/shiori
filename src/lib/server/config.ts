import { z } from 'zod';
import { isIP } from 'node:net';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  PGHOST: z.string().min(1).optional(),
  PGPORT: z.coerce.number().int().min(1).max(65535).optional(),
  PGDATABASE: z.string().min(1).optional(),
  PGUSER: z.string().min(1).optional(),
  PGPASSWORD: z.string().optional(),
  SESSION_SECRET: z.string().min(32),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .default('personal_site_session'),
  DATABASE_SSL: z.enum(['true', 'false']).default('false'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  BACKUP_STATUS_ROOT: z.string().default('./.local/backup-status'),
  CONTENT_ROOT: z.string().min(1).default('./site-content'),
  PUBLIC_SITE_URL: z.string().url().default('http://127.0.0.1:5173'),
  // Further origins served by the same process (comma-separated), e.g. a Tailscale address next to
  // the public HTTPS origin. Owner pages work on every trusted origin and nowhere else.
  EXTRA_SITE_ORIGINS: z.string().optional(),
  TAILSCALE_HTTP: z.enum(['true', 'false']).default('false'),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_OWNER_ID: z.string().regex(/^\d+$/).optional()
});

export type RuntimeConfig = {
  databaseUrl?: string;
  databaseParameters?: { host: string; port: number; database: string; user: string; password: string };
  databaseSsl: boolean;
  sessionSecret: string;
  sessionCookieName: string;
  backupStatusRoot: string;
  contentRoot: string;
  publicSiteUrl: string;
  trustedOrigins: string[];
  nodeEnv: 'development' | 'test' | 'production';
  github?: { clientId: string; clientSecret: string; ownerId: string };
};

export function parseRuntimeConfig(input: Record<string, string | undefined>): RuntimeConfig {
  const normalized = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, key !== 'PGPASSWORD' && value === '' ? undefined : value])
  );
  const parsed = envSchema.parse(normalized);
  const databaseFields = [parsed.PGHOST, parsed.PGPORT, parsed.PGDATABASE, parsed.PGUSER, parsed.PGPASSWORD];
  const independentDatabase = databaseFields.some((value) => value !== undefined);
  if (
    independentDatabase &&
    [parsed.PGHOST, parsed.PGDATABASE, parsed.PGUSER, parsed.PGPASSWORD].some((value) => value === undefined)
  )
    throw new Error('PGHOST, PGDATABASE, PGUSER and PGPASSWORD must be configured together; PGPORT is optional');
  if (!independentDatabase && !parsed.DATABASE_URL)
    throw new Error('DATABASE_URL or complete PGHOST, PGDATABASE, PGUSER and PGPASSWORD is required');
  const siteOrigin = (value: string, name: string) => {
    const origin = new URL(value);
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      throw new Error(`${name} must be an origin`);
    const [firstOctet, secondOctet] = origin.hostname.split('.').map(Number);
    const tailscaleOrigin =
      parsed.TAILSCALE_HTTP === 'true' &&
      isIP(origin.hostname) === 4 &&
      firstOctet === 100 &&
      secondOctet >= 64 &&
      secondOctet <= 127;
    if (
      parsed.NODE_ENV === 'production' &&
      origin.protocol !== 'https:' &&
      !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) &&
      !tailscaleOrigin
    )
      throw new Error('Production requires HTTPS');
    return origin.origin;
  };
  const publicSiteUrl = siteOrigin(parsed.PUBLIC_SITE_URL, 'PUBLIC_SITE_URL');
  const extraOrigins = (parsed.EXTRA_SITE_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => siteOrigin(value, 'EXTRA_SITE_ORIGINS'));
  const trustedOrigins = [...new Set([publicSiteUrl, ...extraOrigins])];
  const githubValues = [parsed.GITHUB_CLIENT_ID, parsed.GITHUB_CLIENT_SECRET, parsed.GITHUB_OWNER_ID];
  if (githubValues.some(Boolean) && githubValues.some((value) => !value)) {
    throw new Error('GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET and GITHUB_OWNER_ID must be configured together');
  }
  return {
    databaseUrl: parsed.DATABASE_URL,
    databaseParameters: independentDatabase
      ? {
          host: parsed.PGHOST!,
          port: parsed.PGPORT ?? 5432,
          database: parsed.PGDATABASE!,
          user: parsed.PGUSER!,
          password: parsed.PGPASSWORD!
        }
      : undefined,
    databaseSsl: parsed.DATABASE_SSL === 'true',
    sessionSecret: parsed.SESSION_SECRET,
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    backupStatusRoot: parsed.BACKUP_STATUS_ROOT,
    contentRoot: parsed.CONTENT_ROOT,
    publicSiteUrl,
    trustedOrigins,
    nodeEnv: parsed.NODE_ENV,
    github:
      parsed.GITHUB_CLIENT_ID && parsed.GITHUB_CLIENT_SECRET && parsed.GITHUB_OWNER_ID
        ? {
            clientId: parsed.GITHUB_CLIENT_ID,
            clientSecret: parsed.GITHUB_CLIENT_SECRET,
            ownerId: parsed.GITHUB_OWNER_ID
          }
        : undefined
  };
}

/** Whether a request origin is one of the site's own entrances. */
export function isTrustedOrigin(config: Pick<RuntimeConfig, 'trustedOrigins'>, origin: string): boolean {
  return config.trustedOrigins.includes(origin);
}

export function runtimeConfigFromEnv(): RuntimeConfig {
  return parseRuntimeConfig(process.env);
}
