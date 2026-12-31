import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { publicPaths, readingMinutes, type PublicType, type PublicRow } from '../../content/public.js';
import { renderMarkdown } from '../markdown/render.js';
import { parseFrontmatter, inferredDate, type ContentFrontmatter } from './frontmatter.js';
import { discoverCover, prepareImageResolver, type AssetDocument } from './assets.js';
import {
  rootIdentity,
  scanContentDirectories,
  readMarkdownFile,
  freezeSnapshot,
  type ContentWarning
} from './files.js';

export type ContentDocument = {
  key: string;
  row: PublicRow;
  markdown: string;
  frontmatter: ContentFrontmatter;
  featured: boolean;
  asset: AssetDocument;
  filePath: string;
  search: { title: string; tags: string; summary: string; details: string; body: string };
};
export type ContentGroup = { id: string; name: string; keys: readonly string[]; count: number };
export type ContentSnapshot = {
  documents: readonly ContentDocument[];
  drafts: number;
  draftsByType: Readonly<Record<PublicType, number>>;
  aliases: Readonly<Record<string, string>>;
  tags: readonly ContentGroup[];
  series: readonly ContentGroup[];
  collections: readonly ContentGroup[];
  warnings: readonly ContentWarning[];
  loadedAt: string;
  revisionKey: string;
};
export type ContentStoreOptions = { debounceMs?: number };
const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
const types = Object.keys(publicPaths) as PublicType[];
const byDate = (a: ContentDocument, b: ContentDocument) =>
  +new Date(b.row.first_published_at) - +new Date(a.row.first_published_at) || a.key.localeCompare(b.key);
export class ContentStore {
  readonly root: string;
  private snapshot?: ContentSnapshot;
  private pending?: Promise<ContentSnapshot>;
  private pendingForce = false;
  private queuedForce?: Promise<ContentSnapshot>;
  private loadInFlight?: Promise<ContentSnapshot>;
  private identity = '';
  private fingerprint = '';
  private lastCheck = -Infinity;
  private nextScheduledAt = Number.POSITIVE_INFINITY;
  private present: string[] = [];
  private physicalRoot = '';
  private readonly debounceMs: number;
  constructor(root = process.env.CONTENT_ROOT ?? './site-content', options: ContentStoreOptions = {}) {
    this.root = resolve(root);
    this.debounceMs = options.debounceMs ?? 2000;
  }
  getSnapshot(): Promise<ContentSnapshot> {
    return this.refresh(false);
  }
  forceReload(): Promise<ContentSnapshot> {
    return this.refresh(true);
  }
  private runLoad(force: boolean): Promise<ContentSnapshot> {
    const previous = this.loadInFlight;
    const work = (previous ? previous.catch(() => undefined) : Promise.resolve())
      .then(() => this.load(force))
      .finally(() => {
        if (this.loadInFlight === work) this.loadInFlight = undefined;
      });
    this.loadInFlight = work;
    return work;
  }
  private refresh(force: boolean): Promise<ContentSnapshot> {
    if (this.pending) {
      if (!force || this.pendingForce) return this.pending;
      return (this.queuedForce ??= this.pending
        .catch(() => undefined)
        .then(() => this.refresh(true))
        .finally(() => {
          this.queuedForce = undefined;
        }));
    }
    this.pendingForce = force;
    const promise = (
      !force && this.snapshot && this.debounceMs > 0
        ? this.checkIdentityOrStale(Date.now() - this.lastCheck >= this.debounceMs)
        : this.runLoad(force)
    ).finally(() => {
      if (this.pending === promise) {
        this.pending = undefined;
        this.pendingForce = false;
      }
    });
    this.pending = promise;
    return promise;
  }
  private async checkIdentityOrStale(revalidate = false): Promise<ContentSnapshot> {
    const scheduleDue = Date.now() >= this.nextScheduledAt;
    try {
      const identity = await rootIdentity(this.root);
      if (
        scheduleDue ||
        identity !== this.identity ||
        this.snapshot?.warnings.some((warning) => warning.path === this.root)
      ) {
        return await this.runLoad(scheduleDue);
      }
    } catch {
      return await this.runLoad(false);
    }
    if (revalidate && !this.loadInFlight) {
      void this.runLoad(false).catch(() => this.snapshot!);
    }
    return this.snapshot!;
  }
  private async load(force: boolean): Promise<ContentSnapshot> {
    try {
      // Inspect the link on every read, independently of the directory scan debounce.
      const now = Date.now();
      const scheduleDue = now >= this.nextScheduledAt;
      const identity = await rootIdentity(this.root);
      force ||= scheduleDue || (this.snapshot?.warnings.some((warning) => warning.path === this.root) ?? false);
      if (!force && this.snapshot && identity === this.identity && now - this.lastCheck < this.debounceMs)
        return this.snapshot;
      const scan = await scanContentDirectories(this.root, Object.values(publicPaths));
      this.lastCheck = Date.now();
      if (
        this.snapshot &&
        this.physicalRoot === scan.physicalRoot &&
        this.present.some((directory) => !scan.present.includes(directory))
      )
        throw new Error('已加载内容目录暂时不可读，保留上一份快照');
      if (!force && this.snapshot && identity === this.identity && scan.fingerprint === this.fingerprint)
        return this.snapshot;
      const warnings = [...scan.warnings];
      const documents: ContentDocument[] = [];
      const draftsByType = Object.fromEntries(types.map((type) => [type, 0])) as Record<PublicType, number>;
      let nextScheduledAt = Number.POSITIVE_INFINITY;
      const evalNow = Date.now();
      for (const type of types)
        for (const file of scan.files[publicPaths[type]]) {
          try {
            const { attributes, body } = parseFrontmatter(await readMarkdownFile(file.path), type);
            if (attributes.draft) {
              draftsByType[type]++;
              continue;
            }
            if (attributes.date) {
              const scheduledMs = new Date(attributes.date).getTime();
              if (Number.isFinite(scheduledMs) && scheduledMs > evalNow) {
                nextScheduledAt = Math.min(nextScheduledAt, scheduledMs);
                draftsByType[type]++;
                continue;
              }
            }
            const asset: AssetDocument = { directory: file.directory, bundle: file.bundle, slug: file.slug, type };
            const cover = attributes.cover ?? (await discoverCover(asset));
            const resolveImage = await prepareImageResolver(asset, body, cover ? [cover] : []);
            const rendered = await renderMarkdown(body, {
              resolveImage,
              stripFirstH1: !attributes.title,
              stripMatchingH1: attributes.title
            });
            const title = attributes.title ?? rendered.extractedTitle ?? '';
            if (!title.trim() && type !== 'moment') throw new Error('缺少 title 或一级标题');
            for (const image of rendered.unresolved)
              warnings.push({ path: file.path, message: `未解析图片：${image}` });
            const resolvedCover = cover ? resolveImage(cover) : null;
            if (cover && !resolvedCover) warnings.push({ path: file.path, message: `未解析封面：${cover}` });
            const summary = attributes.summary ?? [...rendered.text].slice(0, 160).join('');
            const date = attributes.date
              ? new Date(attributes.date).toISOString()
              : inferredDate(file.slug, file.mtime);
            const key = `${type}/${file.slug}`;
            const row: PublicRow = {
              content_id: attributes.id ?? key,
              version_id: createHash('sha256')
                .update(body + JSON.stringify(attributes))
                .digest('hex'),
              type,
              slug: file.slug,
              title,
              summary,
              body_text: rendered.text,
              rendered_html: rendered.html,
              tag_names: [...new Set(attributes.tags)],
              reading_minutes: readingMinutes(rendered.text),
              first_published_at: date,
              published_at: date,
              update_at: attributes.updated ? new Date(attributes.updated).toISOString() : null,
              rss_id: attributes.rssId ?? `urn:personal-site:${type}:${file.slug}`,
              payload: {
                ...attributes,
                type,
                slug: file.slug,
                title,
                body,
                summary,
                commentsEnabled: attributes.comments,
                toc: rendered.toc,
                ...(resolvedCover
                  ? { coverUrl: resolvedCover.src, coverWidth: resolvedCover.width, coverHeight: resolvedCover.height }
                  : {})
              }
            };
            const details = [
              attributes.description,
              attributes.sourceName,
              attributes.author,
              attributes.unavailableReason
            ]
              .filter(Boolean)
              .join(' ');
            documents.push({
              key,
              row,
              markdown: body,
              frontmatter: attributes,
              featured: attributes.featured,
              asset,
              filePath: file.path,
              search: {
                title: normalize(title),
                tags: normalize(row.tag_names!.join(' ')),
                summary: normalize(summary),
                details: normalize(details),
                body: normalize(`${rendered.text} ${body}`)
              }
            });
          } catch (error) {
            warnings.push({ path: file.path, message: error instanceof Error ? error.message : '解析失败' });
          }
        }
      documents.sort(byDate);
      const aliases: Record<string, string> = Object.create(null);
      const keys = new Set(documents.map((document) => document.key));
      const ids = new Set<string>();
      for (const doc of documents) {
        if (ids.has(doc.row.content_id))
          warnings.push({ path: doc.filePath, message: `重复内容 id：${doc.row.content_id}` });
        ids.add(doc.row.content_id);
        for (const alias of doc.frontmatter.aliases) {
          const aliasKey = `${doc.row.type}:${alias}`;
          if (keys.has(`${doc.row.type}/${alias}`) || Object.hasOwn(aliases, aliasKey)) {
            warnings.push({ path: doc.filePath, message: `别名冲突：${alias}` });
            continue;
          }
          aliases[aliasKey] = doc.row.slug;
        }
      }
      const group = (names: (document: ContentDocument) => string[], ordered = false): ContentGroup[] => {
        const groups = new Map<string, ContentDocument[]>();
        for (const doc of documents)
          for (const name of new Set(names(doc))) {
            const list = groups.get(name) ?? [];
            list.push(doc);
            groups.set(name, list);
          }
        return [...groups]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, docs]) => ({
            id: name,
            name,
            count: docs.length,
            keys: (ordered
              ? docs.sort(
                  (a, b) =>
                    (a.frontmatter.order ?? Infinity) - (b.frontmatter.order ?? Infinity) ||
                    +new Date(a.row.first_published_at) - +new Date(b.row.first_published_at) ||
                    a.key.localeCompare(b.key)
                )
              : docs
            ).map((doc) => doc.key)
          }));
      };
      this.snapshot = freezeSnapshot({
        documents,
        draftsByType,
        drafts: Object.values(draftsByType).reduce((a, b) => a + b, 0),
        aliases,
        tags: group((doc) => doc.row.tag_names ?? []),
        series: group((doc) => (doc.frontmatter.series ? [doc.frontmatter.series] : []), true),
        collections: group((doc) =>
          typeof doc.frontmatter.collection === 'string'
            ? [doc.frontmatter.collection]
            : (doc.frontmatter.collection ?? [])
        ),
        warnings,
        loadedAt: new Date().toISOString(),
        revisionKey: createHash('sha256').update(`${identity}${scan.fingerprint}:${nextScheduledAt}`).digest('hex')
      });
      this.identity = identity;
      this.fingerprint = scan.fingerprint;
      this.present = scan.present;
      this.physicalRoot = scan.physicalRoot;
      this.nextScheduledAt = nextScheduledAt;
      return this.snapshot;
    } catch (error) {
      const warning = { path: this.root, message: error instanceof Error ? error.message : '目录读取失败' };
      if (this.snapshot) {
        this.snapshot = freezeSnapshot({
          ...this.snapshot,
          warnings: [...this.snapshot.warnings.filter((item) => item.path !== this.root), warning]
        });
        return this.snapshot;
      }
      const draftsByType = Object.fromEntries(types.map((type) => [type, 0])) as Record<PublicType, number>;
      return freezeSnapshot({
        documents: [],
        drafts: 0,
        draftsByType,
        aliases: {},
        tags: [],
        series: [],
        collections: [],
        warnings: [warning],
        loadedAt: new Date().toISOString(),
        revisionKey: ''
      });
    }
  }
}
const stores = new Map<string, ContentStore>();
export function getContentStore(root = process.env.CONTENT_ROOT ?? './site-content'): ContentStore {
  const path = resolve(root);
  let store = stores.get(path);
  if (!store) {
    store = new ContentStore(path);
    stores.set(path, store);
  }
  return store;
}
