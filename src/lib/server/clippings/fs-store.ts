import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { captureModes, type ClippingCard } from '../../clippings/types.js';
import { splitFrontmatter, inferredDate } from '../content/frontmatter.js';
import {
  rootIdentity,
  scanContentDirectories,
  readMarkdownFile,
  freezeSnapshot,
  type ContentWarning
} from '../content/files.js';
import { prepareImageResolver, type AssetDocument } from '../content/assets.js';
import { renderMarkdown } from '../markdown/render.js';
import { markdownClippingSections, renderMarkdownClippingSections, type RenderedClippingSection } from './reading.js';
import { canonicalUrl, sourceUrl } from './url.js';

const schema = z
  .object({
    title: z.string().max(1000).optional(),
    sourceUrl: z.string().max(2048).optional(),
    canonicalUrl: z.string().max(2048).optional(),
    author: z.string().max(1000).default(''),
    date: z
      .string()
      .refine((date) => /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(date) && Number.isFinite(Date.parse(date)))
      .optional(),
    collection: z.string().max(200).default(''),
    tags: z.array(z.string().min(1).max(200)).max(1000).default([]),
    archived: z.boolean().default(false),
    mode: z.enum(captureModes).default('author'),
    notes: z.string().max(50000).default('')
  })
  .strict();
export type ClippingFsCard = ClippingCard & { slug: string };
export type ClippingFsDocument = {
  clipping: ClippingFsCard;
  markdown: string;
  text: string;
  asset: AssetDocument;
  posts: number[];
};
export type ClippingFsSnapshot = {
  documents: readonly ClippingFsDocument[];
  warnings: readonly ContentWarning[];
  loadedAt: string;
  revisionKey: string;
};
export type ClippingFilter = {
  q?: string;
  host?: string;
  tag?: string;
  collection?: string;
  archived?: boolean;
  page?: number;
};
export type ClippingFacets = {
  hosts: { source_host: string }[];
  collections: { collection: string }[];
  tags: { tag: string }[];
  count: number;
  attention: number;
};
export type ClippingFsPage = { items: ClippingFsCard[]; total: number; page: number; facets: ClippingFacets };
export type ClippingFsDetail = {
  clipping: ClippingFsCard;
  sections: RenderedClippingSection[];
  related: { id: string; slug: string; title: string }[];
};
const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
export class ClippingFsStore {
  readonly root: string;
  private snapshot?: ClippingFsSnapshot;
  private pending?: Promise<ClippingFsSnapshot>;
  private pendingForce = false;
  private queuedForce?: Promise<ClippingFsSnapshot>;
  private identity = '';
  private fingerprint = '';
  private lastCheck = -Infinity;
  private hadDirectory = false;
  private physicalRoot = '';
  private debounceMs: number;
  constructor(root = process.env.CONTENT_ROOT ?? './site-content', options: { debounceMs?: number } = {}) {
    this.root = resolve(root);
    this.debounceMs = options.debounceMs ?? 2000;
  }
  getSnapshot(): Promise<ClippingFsSnapshot> {
    return this.refresh(false);
  }
  forceReload(): Promise<ClippingFsSnapshot> {
    return this.refresh(true);
  }
  private refresh(force: boolean): Promise<ClippingFsSnapshot> {
    if (this.pending) {
      if (!force || this.pendingForce) return this.pending;
      return (this.queuedForce ??= this.pending
        .then(() => this.refresh(true))
        .finally(() => {
          this.queuedForce = undefined;
        }));
    }
    this.pendingForce = force;
    this.pending = this.load(force).finally(() => {
      this.pending = undefined;
      this.pendingForce = false;
    });
    return this.pending;
  }
  private async load(force: boolean): Promise<ClippingFsSnapshot> {
    try {
      const identity = await rootIdentity(this.root);
      force ||= this.snapshot?.warnings.some((warning) => warning.path === this.root) ?? false;
      if (!force && this.snapshot && identity === this.identity && Date.now() - this.lastCheck < this.debounceMs)
        return this.snapshot;
      const scan = await scanContentDirectories(this.root, ['clippings']);
      this.lastCheck = Date.now();
      if (this.hadDirectory && this.physicalRoot === scan.physicalRoot && !scan.present.includes('clippings'))
        throw new Error('收藏目录暂时不可读，保留上一份快照');
      if (!force && this.snapshot && this.identity === identity && this.fingerprint === scan.fingerprint)
        return this.snapshot;
      const documents: ClippingFsDocument[] = [],
        warnings = [...scan.warnings];
      for (const file of scan.files.clippings) {
        try {
          const { attributes, body } = splitFrontmatter(await readMarkdownFile(file.path));
          const data = schema.parse(attributes);
          if (data.sourceUrl) sourceUrl(data.sourceUrl);
          if (data.canonicalUrl) sourceUrl(data.canonicalUrl);
          const asset: AssetDocument = { directory: file.directory, bundle: file.bundle, slug: file.slug };
          const resolveImage = await prepareImageResolver(asset, body);
          const rendered = await renderMarkdown(body, {
            resolveImage,
            stripFirstH1: !data.title,
            stripMatchingH1: data.title
          });
          for (const image of rendered.unresolved) warnings.push({ path: file.path, message: `未解析图片：${image}` });
          const source = data.sourceUrl ?? data.canonicalUrl ?? '';
          const date = data.date ? new Date(data.date).toISOString() : inferredDate(file.slug, file.mtime);
          const images = rendered.html.match(/<img\b/g)?.length ?? 0;
          const clipping: ClippingFsCard = {
            id: file.slug,
            slug: file.slug,
            title: data.title ?? rendered.extractedTitle ?? file.slug,
            source_url: source,
            canonical_url: data.canonicalUrl ?? (source ? canonicalUrl(source) : ''),
            source_host: source ? new URL(source).hostname : '',
            author: data.author,
            mode: data.mode,
            selection: [],
            collection: data.collection,
            tags: [...new Set(data.tags)],
            notes: data.notes,
            archived: data.archived,
            status: rendered.unresolved.length ? 'partial' : 'saved',
            current_version_id: null,
            last_error: rendered.unresolved.length ? '存在未解析图片' : null,
            created_at: date,
            updated_at: date,
            excerpt: [...rendered.text].slice(0, 200).join(''),
            image_count: images,
            failed_images: rendered.unresolved.length
          };
          documents.push({
            clipping,
            markdown: body,
            text: rendered.text,
            asset,
            posts: markdownClippingSections(body, clipping).map((post) => post.number)
          });
        } catch (error) {
          warnings.push({ path: file.path, message: error instanceof Error ? error.message : '解析失败' });
        }
      }
      documents.sort(
        (a, b) =>
          Date.parse(b.clipping.updated_at) - Date.parse(a.clipping.updated_at) ||
          a.clipping.id.localeCompare(b.clipping.id)
      );
      this.snapshot = freezeSnapshot({
        documents,
        warnings,
        loadedAt: new Date().toISOString(),
        revisionKey: createHash('sha256')
          .update(identity + scan.fingerprint)
          .digest('hex')
      });
      this.identity = identity;
      this.fingerprint = scan.fingerprint;
      this.hadDirectory = scan.present.includes('clippings');
      this.physicalRoot = scan.physicalRoot;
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
      return freezeSnapshot({
        documents: [],
        warnings: [warning],
        loadedAt: new Date().toISOString(),
        revisionKey: ''
      });
    }
  }
  async list(filter: ClippingFilter = {}): Promise<ClippingFsPage> {
    const input = z
      .object({
        q: z.string().max(200).default(''),
        host: z.string().default(''),
        tag: z.string().default(''),
        collection: z.string().default(''),
        archived: z.boolean().default(false),
        page: z.number().int().min(1).max(10000).default(1)
      })
      .parse(filter);
    const { documents } = await this.getSnapshot();
    const q = normalize(input.q).trim();
    const matches = documents.filter(
      ({ clipping: card, text }) =>
        card.archived === input.archived &&
        (!q || normalize([card.title, card.notes, card.author, text].join(' ')).includes(q)) &&
        (!input.host || card.source_host === input.host) &&
        (!input.tag || card.tags.includes(input.tag)) &&
        (!input.collection || card.collection === input.collection)
    );
    const unique = (values: string[]) => [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b));
    return {
      items: matches.slice((input.page - 1) * 20, input.page * 20).map((doc) => doc.clipping),
      total: matches.length,
      page: input.page,
      facets: {
        hosts: unique(documents.map((doc) => doc.clipping.source_host)).map((source_host) => ({ source_host })),
        collections: unique(documents.map((doc) => doc.clipping.collection)).map((collection) => ({ collection })),
        tags: unique(documents.flatMap((doc) => doc.clipping.tags)).map((tag) => ({ tag })),
        count: documents.filter((doc) => !doc.clipping.archived).length,
        attention: documents.filter((doc) => !doc.clipping.archived && doc.clipping.failed_images > 0).length
      }
    };
  }
  async get(slug: string): Promise<ClippingFsDetail | null> {
    const { documents } = await this.getSnapshot();
    const doc = documents.find((doc) => doc.clipping.slug === slug);
    if (!doc) return null;
    const copies = documents.map((doc) => ({
      id: doc.clipping.slug,
      canonical_url: doc.clipping.canonical_url,
      posts: doc.posts
    }));
    const resolveImage = await prepareImageResolver(doc.asset, doc.markdown);
    const sections = await renderMarkdownClippingSections(doc.markdown, doc.clipping, copies, { resolveImage });
    const related = documents
      .filter(
        (item) =>
          item !== doc &&
          !item.clipping.archived &&
          doc.clipping.collection &&
          item.clipping.collection === doc.clipping.collection
      )
      .slice(0, 12)
      .map(({ clipping }) => ({ id: clipping.slug, slug: clipping.slug, title: clipping.title }));
    return { clipping: doc.clipping, sections, related };
  }
}
const stores = new Map<string, ClippingFsStore>();
export function getClippingStore(root = process.env.CONTENT_ROOT ?? './site-content'): ClippingFsStore {
  const path = resolve(root);
  let store = stores.get(path);
  if (!store) {
    store = new ClippingFsStore(path);
    stores.set(path, store);
  }
  return store;
}
