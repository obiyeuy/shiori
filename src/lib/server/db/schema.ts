import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core';
// Core retained tables: users, oauth_accounts, sessions, oauth_attempts, rate_limits,
// audit_events, site_settings, service_links. Content and clippings now live on disk.
// SQL migrations are authoritative for deferred constraints and immutable-row triggers.
const time = (name: string) => timestamp(name, { withTimezone: true });
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const contentItems = pgTable(
  'content_items',
  {
    id: uuid('id').primaryKey(),
    type: text('type').notNull(),
    archived: boolean('archived').notNull().default(false),
    publicVersionId: uuid('public_version_id'),
    firstPublishedAt: time('first_published_at')
  },
  (t) => [
    unique().on(t.id, t.type),
    check('content_type', sql`${t.type} in ('article','note','moment','project','tool','resource')`)
  ]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const drafts = pgTable('drafts', {
  id: uuid('id').primaryKey(),
  contentId: uuid('content_id')
    .notNull()
    .unique()
    .references(() => contentItems.id),
  revision: integer('revision').notNull(),
  payload: jsonb('payload').notNull(),
  updatedAt: time('updated_at').notNull().defaultNow(),
  checkpointAt: time('checkpoint_at').notNull().defaultNow()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const versions = pgTable(
  'versions',
  {
    id: uuid('id').primaryKey(),
    contentId: uuid('content_id')
      .notNull()
      .references(() => contentItems.id),
    revision: integer('revision').notNull(),
    payload: jsonb('payload').notNull(),
    publishedAt: time('published_at').notNull(),
    createdAt: time('created_at').notNull().defaultNow(),
    source: text('source').notNull().default('publish')
  },
  (t) => [unique().on(t.contentId, t.id)]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const urlAliases = pgTable(
  'url_aliases',
  { contentId: uuid('content_id').notNull(), type: text('type').notNull(), slug: text('slug').notNull() },
  (t) => [
    primaryKey({ columns: [t.type, t.slug] }),
    foreignKey({ columns: [t.contentId, t.type], foreignColumns: [contentItems.id, contentItems.type] })
  ]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const tags = pgTable('tags', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true })
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const series = pgTable('series', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('series'),
  sortOrder: text('sort_order').notNull().default('manual'),
  archived: boolean('archived').notNull().default(false),
  status: text('status').notNull().default('draft')
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const seriesMembers = pgTable(
  'series_members',
  {
    contentId: uuid('content_id')
      .notNull()
      .references(() => contentItems.id),
    seriesId: uuid('series_id')
      .notNull()
      .references(() => series.id),
    position: integer('position').notNull()
  },
  (t) => [primaryKey({ columns: [t.seriesId, t.contentId] }), unique().on(t.seriesId, t.position)]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const versionTags = pgTable(
  'version_tags',
  {
    versionId: uuid('version_id')
      .notNull()
      .references(() => versions.id),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id),
    nameSnapshot: text('name_snapshot').notNull()
  },
  (t) => [primaryKey({ columns: [t.versionId, t.tagId] })]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const schedules = pgTable(
  'schedules',
  {
    id: uuid('id').primaryKey(),
    contentId: uuid('content_id')
      .notNull()
      .references(() => contentItems.id),
    versionId: uuid('version_id').notNull(),
    status: text('status').notNull(),
    runAt: time('run_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    revision: integer('revision').notNull().default(1),
    nextAttemptAt: time('next_attempt_at'),
    important: boolean('important').notNull().default(false)
  },
  (t) => [
    foreignKey({ columns: [t.contentId, t.versionId], foreignColumns: [versions.contentId, versions.id] }),
    uniqueIndex('schedules_one_open_per_content')
      .on(t.contentId)
      .where(sql`${t.status} in ('pending','running','retrying','failed')`)
  ]
);
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    role: text('role').notNull().unique(),
    passwordDigest: text('password_digest'),
    githubNumericId: text('github_numeric_id').unique()
  },
  (t) => [check('owner_only', sql`${t.role} = 'owner'`)]
);
export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    provider: text('provider').notNull(),
    providerNumericId: text('provider_numeric_id').notNull()
  },
  (t) => [unique().on(t.provider, t.providerNumericId), unique().on(t.userId, t.provider)]
);
export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  tokenDigest: text('token_digest').notNull().unique(),
  createdAt: time('created_at').notNull(),
  lastSeenAt: time('last_seen_at').notNull(),
  reauthenticatedAt: time('reauthenticated_at').notNull(),
  revokedAt: time('revoked_at')
});
export const oauthAttempts = pgTable('oauth_attempts', {
  stateDigest: text('state_digest').primaryKey(),
  verifier: text('verifier').notNull(),
  expiresAt: time('expires_at').notNull(),
  consumedAt: time('consumed_at')
});
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAt: time('reset_at').notNull()
});
export const auditEvents = pgTable('audit_events', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').references(() => users.id),
  action: text('action').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: time('created_at').notNull().defaultNow()
});
export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull()
});
export const serviceLinks = pgTable(
  'service_links',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    status: text('status').notNull(),
    statusUpdatedAt: time('status_updated_at').notNull().defaultNow(),
    host: text('host').notNull().default(''),
    deployment: text('deployment').notNull().default(''),
    composePath: text('compose_path').notNull().default(''),
    isPublic: boolean('is_public').notNull().default(false),
    publicName: text('public_name'),
    publicDescription: text('public_description').notNull().default(''),
    publicUrl: text('public_url'),
    publicCategory: text('public_category').notNull().default('其他'),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (t) => [
    check('service_links_sort_order', sql`${t.sortOrder} between -100000 and 100000`),
    check(
      'service_links_public_fields',
      sql`not ${t.isPublic} or (${t.publicName} is not null and btrim(${t.publicName}) <> '' and btrim(${t.publicDescription}) <> '' and ${t.publicUrl} is not null and ${t.publicUrl} like 'https://%')`
    )
  ]
);

// P1 mappings mirror additive SQL. Do not use schema push: triggers/deferred constraints remain SQL-owned.
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const media = pgTable('media', {
  key: uuid('key').primaryKey(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  bytes: bigint('bytes', { mode: 'number' }).notNull(),
  state: text('state').notNull(),
  width: integer('width'),
  height: integer('height'),
  animated: boolean('animated').notNull().default(false),
  error: text('error'),
  processor: text('processor'),
  createdAt: time('created_at').notNull().defaultNow(),
  processedAt: time('processed_at')
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const mediaVariants = pgTable(
  'media_variants',
  {
    mediaKey: uuid('media_key')
      .notNull()
      .references(() => media.key),
    variant: text('variant').notNull(),
    fileKey: text('file_key').unique(),
    mime: text('mime').notNull(),
    bytes: bigint('bytes', { mode: 'number' }).notNull(),
    publicAt: time('public_at'),
    provider: text('provider').notNull().default('local'),
    remoteKey: text('remote_key'),
    remoteUrl: text('remote_url'),
    remoteAlbumId: bigint('remote_album_id', { mode: 'number' })
  },
  (t) => [primaryKey({ columns: [t.mediaKey, t.variant] })]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const mediaReferences = pgTable('media_references', {
  id: uuid('id').primaryKey(),
  contentId: uuid('content_id')
    .notNull()
    .references(() => contentItems.id),
  versionId: uuid('version_id').references(() => versions.id),
  mediaKey: uuid('media_key')
    .notNull()
    .references(() => media.key),
  variant: text('variant').notNull(),
  scope: text('scope').notNull(),
  revision: integer('revision').notNull()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const publicationOperations = pgTable('publication_operations', {
  key: uuid('key').primaryKey(),
  contentId: uuid('content_id')
    .notNull()
    .references(() => contentItems.id),
  fingerprint: text('fingerprint').notNull(),
  result: jsonb('result').notNull(),
  createdAt: time('created_at').notNull().defaultNow()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const publicationEvents = pgTable('publication_events', {
  id: uuid('id').primaryKey(),
  contentId: uuid('content_id')
    .notNull()
    .references(() => contentItems.id),
  versionId: uuid('version_id')
    .notNull()
    .references(() => versions.id),
  kind: text('kind').notNull(),
  createdAt: time('created_at').notNull().defaultNow()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const publicContent = pgTable('public_content', {
  contentId: uuid('content_id')
    .primaryKey()
    .references(() => contentItems.id),
  versionId: uuid('version_id')
    .notNull()
    .references(() => versions.id),
  type: text('type').notNull(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  bodyText: text('body_text').notNull(),
  renderedHtml: text('rendered_html').notNull(),
  payload: jsonb('payload').notNull(),
  publishedAt: time('published_at').notNull(),
  rssId: text('rss_id').notNull().unique()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const operationStatus = pgTable('operation_status', {
  key: text('key').primaryKey(),
  eventAt: time('event_at').notNull(),
  collectedAt: time('collected_at').notNull(),
  lastSuccessAt: time('last_success_at'),
  lastFailureAt: time('last_failure_at'),
  state: text('state').notNull(),
  detail: jsonb('detail').notNull().default({})
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const clippings = pgTable('clippings', {
  id: uuid('id').primaryKey(),
  canonicalUrl: text('canonical_url').notNull().unique(),
  sourceUrl: text('source_url').notNull(),
  sourceHost: text('source_host').notNull(),
  title: text('title').notNull(),
  author: text('author').notNull().default(''),
  mode: text('mode').notNull().default('author'),
  selection: jsonb('selection').notNull().default([]),
  status: text('status').notNull().default('pending'),
  collection: text('collection').notNull().default(''),
  tags: jsonb('tags').notNull().default([]),
  notes: text('notes').notNull().default(''),
  archived: boolean('archived').notNull().default(false),
  currentVersionId: uuid('current_version_id'),
  captureToken: uuid('capture_token'),
  captureStartedAt: time('capture_started_at'),
  lastError: text('last_error'),
  createdAt: time('created_at').notNull().defaultNow(),
  updatedAt: time('updated_at').notNull().defaultNow()
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const clippingVersions = pgTable(
  'clipping_versions',
  {
    id: uuid('id').primaryKey(),
    clippingId: uuid('clipping_id')
      .notNull()
      .references(() => clippings.id),
    title: text('title').notNull(),
    author: text('author').notNull(),
    bodyMarkdown: text('body_markdown').notNull(),
    bodyText: text('body_text').notNull(),
    rawSnapshot: jsonb('raw_snapshot').notNull(),
    manifest: jsonb('manifest').notNull(),
    contentHash: text('content_hash').notNull(),
    createdAt: time('created_at').notNull().defaultNow()
  },
  (t) => [unique().on(t.clippingId, t.id)]
);
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const clippingImportTokens = pgTable('clipping_import_tokens', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  createdAt: time('created_at').notNull().defaultNow(),
  expiresAt: time('expires_at')
    .notNull()
    .default(sql`now()+interval '180 days'`),
  lastUsedAt: time('last_used_at'),
  revokedAt: time('revoked_at'),
  rateWindow: time('rate_window').notNull().defaultNow(),
  rateCount: integer('rate_count').notNull().default(0)
});
/** @deprecated Legacy mapping retained for migration and pending consumer removal. */
export const clippingImportUploads = pgTable('clipping_import_uploads', {
  id: uuid('id').primaryKey(),
  tokenId: uuid('token_id')
    .notNull()
    .references(() => clippingImportTokens.id),
  sourceUrl: text('source_url').notNull(),
  mediaKey: uuid('media_key')
    .notNull()
    .references(() => media.key),
  sha256: text('sha256').notNull(),
  createdAt: time('created_at').notNull().defaultNow(),
  expiresAt: time('expires_at')
    .notNull()
    .default(sql`now()+interval '7 days'`)
});
