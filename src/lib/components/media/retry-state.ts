export type MediaItem = Record<string, string | number | null>;

export function mergeMediaRetry(items: MediaItem[], selected: MediaItem | null, key: string, result: MediaItem) {
  const nextItems = items.map((item) => (String(item.key) === key ? { ...item, ...result } : item));
  const nextSelected = selected && String(selected.key) === key ? { ...selected, ...result } : selected;
  return { items: nextItems, selected: nextSelected };
}
