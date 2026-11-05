/** Map a selection offset through one contiguous text replacement. */
export function mapTextOffset(before: string, after: string, offset: number) {
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  )
    suffix++;
  if (offset <= prefix) return offset;
  if (offset >= before.length - suffix) return Math.max(prefix, offset + after.length - before.length);
  return after.length - suffix;
}
export function textRange(root: Node, start: number, end = start) {
  const range = document.createRange(),
    walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null,
    total = 0,
    startFound = false;
  while ((node = walker.nextNode())) {
    const length = node.textContent?.length ?? 0;
    if (!startFound && start <= total + length) {
      range.setStart(node, Math.max(0, start - total));
      startFound = true;
    }
    if (startFound && end <= total + length) {
      range.setEnd(node, Math.max(0, end - total));
      return range;
    }
    total += length;
  }
  range.selectNodeContents(root);
  range.collapse(false);
  return range;
}
