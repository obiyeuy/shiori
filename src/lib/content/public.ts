import type { ContentType } from './types.js';
export const publicPaths = {
  article: 'articles',
  note: 'notes',
  moment: 'moments',
  project: 'projects',
  tool: 'tools',
  resource: 'resources'
} as const satisfies Record<ContentType, string>;
export type PublicType = ContentType;
export const publicLabels: Record<PublicType, string> = {
  article: '文章',
  note: '笔记',
  moment: '动态',
  project: '作品',
  tool: '工具',
  resource: '资源'
};
export function publicHref(type: PublicType, slug: string) {
  return `/${publicPaths[type]}/${encodeURIComponent(slug)}`;
}
export type PublicRow = {
  content_id: string;
  version_id: string;
  type: PublicType;
  slug: string;
  title: string;
  summary: string;
  body_text: string;
  rendered_html: string;
  payload: Record<string, unknown>;
  tag_names?: string[];
  reading_minutes?: number;
  media_urls?: Record<string, string>;
  media_dimensions?: Record<string, { width: number; height: number }>;
  published_at: string | Date;
  first_published_at: string | Date;
  rss_id: string;
  update_at?: string | Date | null;
};
export type PublicCard = Omit<PublicRow, 'body_text' | 'rendered_html'> & { reading_minutes: number };
export function readingMinutes(value: string) {
  return Math.max(1, Math.ceil(value.trim().length / 350));
}
export type PublicNavigationItem = Pick<PublicRow, 'content_id' | 'type' | 'slug' | 'title' | 'summary'>;
export type PublicDetailNavigation = {
  memberships?: { id: string; name: string; kind: 'series' | 'collection' }[];
  series: null | {
    id: string;
    name: string;
    total: number;
    previous: PublicNavigationItem | null;
    next: PublicNavigationItem | null;
  };
  previous: PublicNavigationItem | null;
  next: PublicNavigationItem | null;
  related: PublicNavigationItem[];
};
