import type { Pool } from 'pg';
import { mkdir, readdir, readFile, writeFile, realpath } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { publicPaths, type PublicType } from '../../content/public.js';
import { validSlug } from '../content/frontmatter.js';
import { safePublicUrl } from '../content/validation.js';

export const migrationTables = [
  'content_items',
  'public_content',
  'versions',
  'drafts',
  'tags',
  'version_tags',
  'url_aliases',
  'publication_events',
  'media',
  'media_variants',
  'clippings',
  'clipping_versions',
  'site_settings',
  'series',
  'series_members'
] as const;
export type MigrationTable = (typeof migrationTables)[number];
export type MigrationRow = Record<string, unknown>;
export type MigrationSnapshot = Record<MigrationTable, MigrationRow[]>;
export type ExportImage = {
  path: string;
  root: 'content' | 'unreferenced';
  sha256: string;
  bytes: number;
  clipping: boolean;
};
export type MigrationReport = {
  format: 1;
  exportedAt: string;
  counts: {
    content: number;
    published: number;
    drafts: number;
    clippings: number;
    media: number;
    unpublishedDraftDiffs: number;
  };
  documents: { key: string; path: string; draft: boolean; id: string; rssId: string }[];
  clippings: { slug: string; path: string }[];
  media: { key: string; referenced: boolean; paths: string[]; sha256: string; error?: string }[];
  images: ExportImage[];
  warnings: string[];
  unreferencedRoot: string;
};
export type ExportOptions = {
  out: string;
  unreferencedOut: string;
  fetch?: (url: string) => Promise<Response>;
  mediaRoot?: string;
};
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
const object = (value: unknown): MigrationRow =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as MigrationRow) : {};
const string = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const date = (value: unknown, fallback: string): string => {
  const parsed = value instanceof Date ? value : new Date(string(value));
  return Number.isFinite(+parsed) ? parsed.toISOString() : fallback;
};
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item
  );
export function serializeFrontmatter(attributes: Record<string, unknown>, body: string): string {
  return (
    '---\n' +
    Object.entries(attributes)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
      .join('\n') +
    '\n---\n\n' +
    body +
    '\n'
  );
}
export async function readMigrationSnapshot(pool: Pool): Promise<MigrationSnapshot> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const snapshot = {} as MigrationSnapshot;
    for (const table of migrationTables) snapshot[table] = (await client.query(`SELECT * FROM "${table}"`)).rows;
    await client.query('COMMIT');
    return snapshot;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
export function rewriteMediaReferences(source: string, references: ReadonlyMap<string, string>): string {
  let rewritten = source;
  // Longest first prevents an original variant URL being partially rewritten as a display URL.
  for (const [from, to] of [...references].sort(([a], [b]) => b.length - a.length))
    rewritten = rewritten.split(from).join(to);
  return rewritten;
}
const mediaReferencePattern =
  /(?:media:|(?:https?:\/\/[^\s/<>"'()[\]]+)?\/media\/(?:public|private)\/)([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/original|\?variant=original)?/gi;
const hostPattern = /https?:\/\/img\.20031224\.xyz\/[^\s<>"'()[\]]+/gi;
export async function exportSnapshot(snapshot: MigrationSnapshot, options: ExportOptions): Promise<MigrationReport> {
  const out = resolve(options.out),
    orphanRoot = resolve(options.unreferencedOut);
  if (out === orphanRoot || orphanRoot.startsWith(out + sep) || out.startsWith(orphanRoot + sep))
    throw new Error('孤立媒体必须使用独立输出目录');
  for (const path of [out, orphanRoot]) {
    await mkdir(path, { recursive: true, mode: 0o700 });
    if ((await readdir(path)).length) throw new Error(`输出目录须为空：${path}`);
  }
  const now = new Date().toISOString();
  const report: MigrationReport = {
    format: 1,
    exportedAt: now,
    counts: {
      content: 0,
      published: 0,
      drafts: 0,
      clippings: 0,
      media: snapshot.media.length,
      unpublishedDraftDiffs: 0
    },
    documents: [],
    clippings: [],
    media: [],
    images: [],
    warnings: [],
    unreferencedRoot: orphanRoot
  };
  const fetcher = options.fetch ?? ((url: string) => fetch(url, { signal: AbortSignal.timeout(30000) }));
  const variants = new Map<string, MigrationRow[]>();
  const remoteKeys = new Map<string, string>();
  const mediaRecords = new Map(snapshot.media.map((row) => [String(row.key), row]));
  for (const row of snapshot.media_variants) {
    const key = String(row.media_key),
      list = variants.get(key) ?? [];
    list.push(row);
    variants.set(key, list);
    if (row.remote_url) remoteKeys.set(String(row.remote_url), key);
  }
  const downloaded = new Map<string, { bytes: Buffer; extension: string; hash: string }>();
  const referenced = new Set<string>();
  const paths = new Map<string, string[]>();
  async function download(key: string, direct?: string) {
    if (!/^(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|remote-[a-f0-9]{24})$/.test(key))
      throw new Error('无效媒体标识');
    const cached = downloaded.get(key);
    if (cached) return cached;
    const sources = [...(variants.get(key) ?? [])].sort(
      (a, b) => Number(b.variant === 'original') - Number(a.variant === 'original')
    );
    if (direct) sources.push({ remote_url: direct });
    const failures: string[] = [];
    for (const candidate of sources) {
      try {
        let bytes: Buffer;
        if (candidate.remote_url) {
          const url = String(candidate.remote_url);
          if (!url.startsWith('https://') || !safePublicUrl(url)) throw new Error('不安全下载 URL');
          const response = await fetcher(url);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          if (Number(response.headers.get('content-length')) > 100 * 1024 * 1024) throw new Error('原图超过 100 MiB');
          bytes = Buffer.from(await response.arrayBuffer());
        } else if (candidate.file_key && options.mediaRoot) {
          const name = String(candidate.file_key);
          if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) throw new Error('无效本地图像路径');
          const root = await realpath(options.mediaRoot),
            path = await realpath(resolve(root, name));
          if (!path.startsWith(root + sep)) throw new Error('本地图像逃逸');
          bytes = await readFile(path);
        } else continue;
        if (bytes.length > 100 * 1024 * 1024) throw new Error('原图超过 100 MiB');
        const metadata = await sharp(bytes).metadata();
        const extension = (
          { jpeg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif', heif: 'avif' } as Record<string, string>
        )[metadata.format ?? ''];
        if (!extension || !metadata.width || !metadata.height) throw new Error('不是可解码位图');
        const result = { bytes, extension, hash: sha256(bytes) };
        downloaded.set(key, result);
        if (failures.length) report.warnings.push(`媒体 ${key} 已回退至可用变体`);
        return result;
      } catch (error) {
        failures.push(error instanceof Error ? error.message : '下载失败');
      }
    }
    throw new Error(`媒体 ${key} 无法迁出：${failures.join('; ') || '没有可用原图或展示图'}`);
  }
  async function saveImage(
    key: string,
    directory: string,
    clipping: boolean,
    cover = false,
    expected?: string,
    direct?: string
  ): Promise<string> {
    referenced.add(key);
    const image = await download(key, direct);
    if (expected && image.hash !== expected.toLowerCase()) throw new Error(`收藏图片 SHA-256 不匹配：${key}`);
    const name = cover ? `cover.${image.extension}` : `assets/${key}.${image.extension}`;
    const path = resolve(directory, name);
    const existing = report.images.find((image) => image.root === 'content' && image.path === relative(out, path));
    if (!existing) {
      await mkdir(resolve(path, '..'), { recursive: true, mode: 0o700 });
      await writeFile(path, image.bytes, { flag: 'wx', mode: 0o600 });
      report.images.push({
        root: 'content',
        path: relative(out, path),
        sha256: image.hash,
        bytes: image.bytes.length,
        clipping
      });
    }
    const mediaPaths = paths.get(key) ?? [];
    if (!mediaPaths.includes(relative(out, path))) mediaPaths.push(relative(out, path));
    paths.set(key, mediaPaths);
    return name;
  }
  async function migrateBody(
    body: string,
    payload: MigrationRow,
    directory: string,
    clipping: boolean,
    manifestImages: unknown[] = []
  ) {
    const map = new Map<string, string>();
    for (const rawImage of manifestImages) {
      const image = object(rawImage);
      if (image.state !== 'ready') {
        report.warnings.push(`收藏包含未保存图片：${string(image.source)}`);
        continue;
      }
      const key =
        string(image.mediaKey) ||
        remoteKeys.get(string(image.url)) ||
        `remote-${sha256(string(image.source)).slice(0, 24)}`;
      const target = await saveImage(
        key,
        directory,
        clipping,
        false,
        string(image.sha256) || undefined,
        string(image.url) || string(image.source)
      );
      if (image.source) map.set(String(image.source), target);
      if (image.url) map.set(String(image.url), target);
    }
    const combined = [body, ...array(payload.gallery).map(String)].join('\n');
    const matches = [...combined.matchAll(mediaReferencePattern)];
    for (const match of matches) {
      const key = match[1].toLowerCase();
      if (!map.has(match[0])) map.set(match[0], await saveImage(key, directory, clipping));
    }
    for (const [url, key] of remoteKeys)
      if (combined.includes(url)) map.set(url, await saveImage(key, directory, clipping));
    for (const url of combined.match(hostPattern) ?? [])
      if (!map.has(url)) {
        const key = remoteKeys.get(url) ?? `remote-${sha256(url).slice(0, 24)}`;
        map.set(url, await saveImage(key, directory, clipping, false, undefined, url));
      }
    let rewritten = rewriteMediaReferences(body, map);
    for (const value of array(payload.gallery)) {
      const key = String(value),
        url = map.get(key) ?? (mediaRecords.has(key) ? await saveImage(key, directory, clipping) : undefined);
      if (url && !rewritten.includes(`](${url})`)) rewritten += `\n\n![作品图片](${url})`;
    }
    return rewritten;
  }
  const chosenSlugs = new Set<string>();
  const idToKey = new Map<string, string>();
  // Always allocate slugs for published items before drafts so a draft cannot steal a live URL.
  const orderedContentItems = [...snapshot.content_items].sort(
    (a, b) => Number(Boolean(b.public_version_id)) - Number(Boolean(a.public_version_id))
  );
  for (const item of orderedContentItems) {
    const id = String(item.id),
      type = String(item.type) as PublicType;
    if (!Object.hasOwn(publicPaths, type)) throw new Error(`不支持的内容类型：${type}`);
    const published = snapshot.public_content.find(
      (row) => row.content_id === id && row.version_id === item.public_version_id
    );
    const draft = snapshot.drafts.find((row) => row.content_id === id);
    const version = snapshot.versions.find((row) => row.id === item.public_version_id);
    const historical = snapshot.versions
      .filter((row) => row.content_id === id)
      .sort(
        (a, b) =>
          Date.parse(String(b.created_at ?? b.published_at)) - Date.parse(String(a.created_at ?? a.published_at))
      )[0];
    const payload = object(
      published?.payload ?? (item.public_version_id ? version?.payload : draft?.payload) ?? historical?.payload
    );
    if (item.public_version_id && !published) throw new Error(`公开版本缺少投影，停止以避免降级为草稿：${id}`);
    const rawSlug = string(published?.slug ?? payload.slug);
    let slug = validSlug(rawSlug) ? rawSlug : `legacy-${id}`;
    if (!validSlug(slug)) throw new Error(`无法生成有效 slug：${id}`);
    if (chosenSlugs.has(`${type}/${slug}`)) slug = `legacy-${id}`;
    if (chosenSlugs.has(`${type}/${slug}`)) throw new Error('迁出 slug 冲突');
    chosenSlugs.add(`${type}/${slug}`);
    idToKey.set(id, `${type}/${slug}`);
    const directory = resolve(out, publicPaths[type], slug);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const body = await migrateBody(string(payload.body), payload, directory, false);
    const isDraft = !published;
    const tags = snapshot.version_tags
      .filter((tag) => tag.version_id === published?.version_id)
      .map((tag) => string(tag.name_snapshot) || string(snapshot.tags.find((row) => row.id === tag.tag_id)?.name));
    if (!published)
      for (const tag of array(payload.tags))
        tags.push(string(snapshot.tags.find((row) => row.id === tag)?.name, String(tag)));
    const aliases = snapshot.url_aliases
      .filter((alias) => alias.content_id === id && alias.slug !== slug)
      .map((alias) => String(alias.slug));
    const update = snapshot.publication_events
      .filter((event) => event.content_id === id && event.kind === 'important')
      .map((event) => date(event.created_at, now))
      .sort()
      .at(-1);
    const attributes: MigrationRow = {
      title: string(payload.title, string(published?.title)),
      date: date(item.first_published_at ?? published?.published_at ?? draft?.updated_at, now),
      updated: update,
      draft: isDraft,
      tags: [...new Set(tags)],
      summary: string(payload.summary, string(published?.summary)),
      comments:
        typeof payload.commentsEnabled === 'boolean'
          ? payload.commentsEnabled
          : ['article', 'note', 'project'].includes(type),
      aliases,
      id,
      rssId: string(published?.rss_id, `urn:uuid:${id}`)
    };
    for (const field of [
      'description',
      'projectStatus',
      'demoUrl',
      'codeUrl',
      'toolStatus',
      'toolUrl',
      'unavailableReason',
      'sourceName',
      'sourceUrl',
      'author'
    ])
      if (payload[field] !== undefined) attributes[field] = payload[field];
    if (payload.cover) {
      const key = String(payload.cover),
        mapped = remoteKeys.get(key) ?? key.replace(/^media:/, '');
      attributes.cover = await saveImage(
        mapped,
        directory,
        false,
        true,
        undefined,
        key.startsWith('https://') ? key : undefined
      );
    }
    const membership = snapshot.series_members.find((member) => member.content_id === id);
    const group =
      membership && snapshot.series.find((group) => group.id === membership.series_id && group.status === 'public');
    if (group) {
      attributes[group.kind === 'collection' ? 'collection' : 'series'] = group.name;
      attributes.order = membership!.position;
    }
    if (array(payload.related).length) attributes.related = array(payload.related).map(String);
    const path = relative(out, resolve(directory, 'index.md'));
    await writeFile(resolve(out, path), serializeFrontmatter(attributes, body), { flag: 'wx', mode: 0o600 });
    report.documents.push({ key: `${type}/${slug}`, path, draft: isDraft, id, rssId: String(attributes.rssId) });
    report.counts.content++;
    report.counts[isDraft ? 'drafts' : 'published']++;
    if (published && draft && stable(draft.payload) !== stable(published.payload)) {
      const diffDirectory = resolve(out, 'unpublished-draft-diffs', publicPaths[type], slug);
      await mkdir(diffDirectory, { recursive: true, mode: 0o700 });
      const draftPayload = object(draft.payload);
      const diffBody = await migrateBody(string(draftPayload.body), draftPayload, diffDirectory, false);
      const draftAttributes: MigrationRow = {
        ...attributes,
        title: draftPayload.title ?? attributes.title,
        draft: true
      };
      for (const field of [
        'summary',
        'description',
        'projectStatus',
        'demoUrl',
        'codeUrl',
        'toolStatus',
        'toolUrl',
        'unavailableReason',
        'sourceName',
        'sourceUrl',
        'author',
        'related'
      ]) {
        if (draftPayload[field] !== undefined) draftAttributes[field] = draftPayload[field];
        else delete draftAttributes[field];
      }
      if (typeof draftPayload.commentsEnabled === 'boolean') draftAttributes.comments = draftPayload.commentsEnabled;
      draftAttributes.tags = array(draftPayload.tags).map((tag) =>
        string(snapshot.tags.find((row) => row.id === tag)?.name, String(tag))
      );
      if (draftPayload.cover)
        draftAttributes.cover = await saveImage(String(draftPayload.cover), diffDirectory, false, true);
      else delete draftAttributes.cover;
      await writeFile(resolve(diffDirectory, 'index.md'), serializeFrontmatter(draftAttributes, diffBody), {
        flag: 'wx',
        mode: 0o600
      });
      report.counts.unpublishedDraftDiffs++;
      report.warnings.push(`已保留未发布差异：${type}/${slug}`);
    }
  }
  for (const clipping of snapshot.clippings) {
    const slug = String(clipping.id);
    if (!validSlug(slug)) throw new Error(`无效收藏 id：${slug}`);
    const version = snapshot.clipping_versions.find(
      (version) => version.id === clipping.current_version_id && version.clipping_id === clipping.id
    );
    const directory = resolve(out, 'clippings', slug);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const manifest = object(version?.manifest);
    const body = await migrateBody(string(version?.body_markdown), {}, directory, true, array(manifest.images));
    const attributes = {
      title: string(version?.title, string(clipping.title)),
      sourceUrl: string(clipping.source_url),
      canonicalUrl: string(clipping.canonical_url),
      author: string(version?.author, string(clipping.author)),
      date: date(clipping.created_at, now),
      collection: string(clipping.collection),
      tags: array(clipping.tags),
      archived: clipping.archived === true,
      mode: string(clipping.mode, 'author'),
      notes: string(clipping.notes)
    };
    const path = relative(out, resolve(directory, 'index.md'));
    await writeFile(resolve(out, path), serializeFrontmatter(attributes, body), { flag: 'wx', mode: 0o600 });
    report.clippings.push({ slug, path });
    report.counts.clippings++;
    if (!version) report.warnings.push(`收藏尚无已保存版本，保留元数据：${slug}`);
  }
  for (const media of snapshot.media) {
    const key = String(media.key);
    const isReferenced = referenced.has(key);
    try {
      const image = await download(key);
      if (!isReferenced) {
        const name = `${key}.${image.extension}`;
        await writeFile(resolve(orphanRoot, name), image.bytes, { flag: 'wx', mode: 0o600 });
        report.images.push({
          root: 'unreferenced',
          path: name,
          sha256: image.hash,
          bytes: image.bytes.length,
          clipping: false
        });
        paths.set(key, [name]);
      }
      report.media.push({ key, referenced: isReferenced, paths: paths.get(key) ?? [], sha256: image.hash });
    } catch (error) {
      if (isReferenced) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      report.warnings.push(`孤立媒体下载失败（已跳过，不影响正文迁出）：${key} (${reason})`);
      report.media.push({ key, referenced: false, paths: [], sha256: '', error: reason });
    }
  }
  const settings = snapshot.site_settings
    .filter((row) => !['image-host', 'banner'].includes(String(row.key)))
    .map((row) => ({
      ...row,
      value: ['featured-content', 'home-projects'].includes(String(row.key))
        ? array(row.value).flatMap((id) => {
            const key = idToKey.get(String(id)) ?? (chosenSlugs.has(String(id)) ? String(id) : undefined);
            return key ? [key] : [];
          })
        : row.value
    }));
  await writeFile(resolve(out, 'site-settings-migration.json'), JSON.stringify(settings, null, 2), {
    flag: 'wx',
    mode: 0o600
  });
  // Preserve every historical version and original draft in the non-synced archive directory (never inside site-content/).
  await writeFile(resolve(orphanRoot, 'source-snapshot.json.gz'), gzipSync(JSON.stringify(snapshot)), {
    flag: 'wx',
    mode: 0o600
  });
  await writeFile(resolve(out, 'migration-report.json'), JSON.stringify(report, null, 2), { flag: 'wx', mode: 0o600 });
  return report;
}
export async function exportFromDatabase(pool: Pool, options: ExportOptions): Promise<MigrationReport> {
  return exportSnapshot(await readMigrationSnapshot(pool), options);
}
