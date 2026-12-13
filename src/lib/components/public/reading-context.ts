export type Heading = { level: 2 | 3; text: string; id: string };
export type NavigationItem = { content_id: string; type: string; slug: string; title: string; summary: string };
function textFromHtml(value: string) {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}
function slugify(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'section'
  );
}
function reservedIds(html: string) {
  const ids = new Set<string>();
  for (const match of html.matchAll(/<(?!h[23]\b)[a-z][^>]*\sid=(['"])(.*?)\1[^>]*>/gi)) ids.add(match[2]);
  return ids;
}
function createHeadingIdAllocator(used = new Set<string>()) {
  const counts = new Map<string, number>();
  return (text: string) => {
    const base = slugify(text);
    let ordinal = counts.get(base) ?? 0;
    let id = ordinal === 0 ? base : `${base}-${ordinal + 1}`;
    while (used.has(id)) {
      ordinal += 1;
      id = `${base}-${ordinal + 1}`;
    }
    counts.set(base, ordinal);
    used.add(id);
    return id;
  };
}
export function extractHeadings(html: string): Heading[] {
  const nextId = createHeadingIdAllocator(reservedIds(html));
  const result: Heading[] = [];
  for (const match of html.matchAll(/<h([23])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi)) {
    const level = Number(match[1]) as 2 | 3;
    const text = textFromHtml(match[2]);
    if (!text) continue;
    result.push({ level, text, id: nextId(text) });
  }
  return result;
}
export function readingProgress(start: number, end: number, position: number): number | null {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start < 40) return null;
  return Math.max(0, Math.min(100, Math.round(((position - start) / (end - start)) * 100)));
}
export function uniqueNavigation(currentId: string, items: NavigationItem[]): NavigationItem[] {
  const seen = new Set<string>([currentId]);
  return items.filter((item) => {
    if (!item?.content_id || seen.has(item.content_id)) return false;
    seen.add(item.content_id);
    return true;
  });
}
export function decorateHeadings(html: string): string {
  const nextId = createHeadingIdAllocator(reservedIds(html));
  return html.replace(/<h([23])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (whole, level: string, raw: string) => {
    const text = textFromHtml(raw);
    if (!text) return whole.replace(/\s+id=(['"])[^'" ]*\1/i, '');
    return `<h${level} id="${nextId(text)}">${raw}</h${level}>`;
  });
}
