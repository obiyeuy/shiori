export const captureModes = ['author', 'main', 'selected', 'all'] as const;
export type CaptureMode = (typeof captureModes)[number];
export const modeLabels: Record<CaptureMode, string> = {
  author: '主楼与作者补充',
  main: '仅主楼',
  selected: '指定楼层',
  all: '全部可见楼层'
};
export type SavedPost = {
  number: number;
  author: string;
  name: string;
  createdAt: string | null;
  updatedAt: string | null;
  html: string;
  markdown?: string;
  url: string;
};
export type SourceSnapshot = {
  format: 1;
  kind: 'discourse' | 'web' | 'manual';
  title: string;
  author: string;
  url: string;
  fetchedAt: string;
  updatedAt: string | null;
  posts: SavedPost[];
  totalPosts: number | null;
  requestedPosts: number[];
  warnings: string[];
  incomplete?: boolean;
};
export type ClippingImage = {
  source: string;
  alt: string;
  state: 'ready' | 'failed';
  mediaKey?: string;
  url?: string;
  sha256?: string;
  bytes?: number;
  mime?: string;
  name?: string;
  error?: string;
};
export type CaptureManifest = {
  images: ClippingImage[];
  warnings: string[];
  posts: number[];
  totalPosts: number | null;
  mode: CaptureMode;
  sourceFetchedAt: string;
};
export type ClippingCard = {
  id: string;
  source_url: string;
  canonical_url: string;
  source_host: string;
  title: string;
  author: string;
  status: 'pending' | 'capturing' | 'saved' | 'partial' | 'failed';
  mode: CaptureMode;
  selection: number[];
  collection: string;
  tags: string[];
  notes: string;
  archived: boolean;
  current_version_id: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  excerpt: string;
  image_count: number;
  failed_images: number;
};
export type ClippingVersion = {
  id: string;
  clipping_id: string;
  title: string;
  author: string;
  body_markdown: string;
  body_text: string;
  raw_snapshot: SourceSnapshot;
  manifest: CaptureManifest;
  content_hash: string;
  created_at: string;
};
