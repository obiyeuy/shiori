import { formatDate as dateLabel } from '$lib/presentation/format';
export { dateLabel };
import { publicHref, publicLabels, publicPaths, type PublicCard, type PublicRow } from '$lib/content/public';
import type { CardCover } from './demo-content-covers';

export type ListingItem = PublicRow | PublicCard;

export function itemHref(item: ListingItem) {
  return publicHref(item.type, item.slug);
}
export function itemLabel(item: ListingItem) {
  return item.title || item.summary || publicLabels[item.type];
}
export function isUpdated(item: ListingItem) {
  return !!item.update_at && new Date(item.update_at).getTime() > new Date(item.first_published_at).getTime();
}
export function readingTime(item: ListingItem) {
  return item.reading_minutes ?? 1;
}
export function tagsFor(item: ListingItem) {
  return Array.isArray(item.tag_names)
    ? item.tag_names.filter((tag) => typeof tag === 'string' && tag.trim()).slice(0, 4)
    : [];
}
const statusLabels: Record<'project' | 'tool', Record<string, string>> = {
  project: { completed: '已完成', 'in-progress': '进行中', paused: '暂停', stopped: '已停止' },
  tool: { available: '可用', maintenance: '维护中', unavailable: '暂不可用', retired: '已停用' }
};
export function statusLabel(value: unknown, kind: 'project' | 'tool' = 'project') {
  return statusLabels[kind][String(value)] ?? '';
}
export function coverFor(item: ListingItem, demoCovers: Record<string, CardCover>) {
  return typeof item.payload.cover === 'string' && item.payload.cover
    ? {
        src:
          typeof item.payload.coverUrl === 'string' && item.payload.coverUrl.startsWith('https://')
            ? item.payload.coverUrl
            : `/media/public/${item.payload.cover}`
      }
    : (demoCovers[item.slug] ?? null);
}
export function externalHref(item: ListingItem) {
  const value =
    item.type === 'tool'
      ? item.payload.toolUrl
      : item.type === 'resource'
        ? item.payload.sourceUrl
        : item.type === 'project'
          ? item.payload.demoUrl
          : null;
  return typeof value === 'string' && value.trim() ? value : null;
}
export function externalLabel(item: ListingItem) {
  return item.type === 'tool' ? '打开工具' : item.type === 'resource' ? '访问来源' : '打开演示';
}
export function typePath(item: ListingItem) {
  return publicPaths[item.type];
}
