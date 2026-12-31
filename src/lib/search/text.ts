export type SearchSegment = { text: string; matched: boolean };

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function searchableText(text: string) {
  const characters = Array.from(segmenter.segment(text), (part) => part.segment);
  const offsets: number[] = [];
  const normalized = characters
    .map((character, index) => {
      const value = character.normalize('NFKC').toLowerCase();
      for (let i = 0; i < value.length; i++) offsets.push(index);
      return value;
    })
    .join('');
  return { characters, offsets, normalized };
}

/** Return text nodes, including literal markup and punctuation, for safe template rendering. */
export function highlightSegments(text: string, terms: readonly string[]): SearchSegment[] {
  const { characters, offsets, normalized } = searchableText(text);
  const changes = new Int32Array(characters.length + 1);
  for (const term of new Set(terms.map((raw) => raw.normalize('NFKC').toLowerCase()))) {
    if (!term) continue;
    let from = 0;
    let at: number;
    while ((at = normalized.indexOf(term, from)) !== -1) {
      changes[offsets[at]]++;
      changes[offsets[at + term.length - 1] + 1]--;
      from = at + 1;
    }
  }
  const result: SearchSegment[] = [];
  let active = 0;
  for (let i = 0; i < characters.length; i++) {
    active += changes[i];
    const matched = active > 0;
    const last = result.at(-1);
    if (last?.matched === matched) last.text += characters[i];
    else result.push({ text: characters[i], matched });
  }
  return result;
}

export function contextSnippet(text: string, terms: readonly string[], requireMatch = true): string {
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  if (!collapsed) return '';
  const normalizedTerms = [
    ...new Set(terms.filter(Boolean).map((term) => term.normalize('NFKC').toLowerCase()))
  ].filter(Boolean);
  if (requireMatch) {
    if (!normalizedTerms.length) return '';
    const folded = collapsed.normalize('NFKC').toLowerCase();
    if (!normalizedTerms.some((term) => folded.includes(term))) return '';
  } else if (!normalizedTerms.length) {
    const head: string[] = [];
    let truncated = false;
    for (const part of segmenter.segment(collapsed)) {
      if (head.length >= 160) {
        truncated = true;
        break;
      }
      head.push(part.segment);
    }
    return head.join('') + (truncated ? '…' : '');
  }
  const { characters, offsets, normalized } = searchableText(collapsed);
  const matches = normalizedTerms.map((term) => normalized.indexOf(term)).filter((index) => index >= 0);
  if (!matches.length && requireMatch) return '';
  const at = matches.length ? offsets[Math.min(...matches)] : 0;
  const start = Math.max(0, at - 60);
  const end = Math.min(characters.length, start + 160);
  return (start ? '…' : '') + characters.slice(start, end).join('') + (end < characters.length ? '…' : '');
}
