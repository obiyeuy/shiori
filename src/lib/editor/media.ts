const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

function replaceMarkdownDestinations(markdown: string, convert: (key: string, original: boolean) => string): string {
  const lines = markdown.split('\n');
  let fence: string | null = null;
  return lines
    .map((line) => {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
      if (fence) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
        return line;
      }
      if (marker) {
        fence = marker;
        return line;
      }
      const rewrite = (segment: string) =>
        segment
          .replace(
            new RegExp(`(\\]\\(\\s*<?)media:(${uuid})(\\/original)?(?=[>\\s)])`, 'g'),
            (_, open, key, original) => open + convert(key, !!original)
          )
          .replace(
            new RegExp(`(\\]\\(\\s*<?)\\/media\\/private\\/(${uuid})(\\?variant=original)?(?=[>\\s)])`, 'g'),
            (_, open, key, original) => open + convert(key, !!original)
          )
          .replace(
            new RegExp(`(^|\\s)(\\[[^\\]\\n]+\\]:\\s*<?)media:(${uuid})(\\/original)?(?=[>\\s])`, 'g'),
            (_, lead, open, key, original) => lead + open + convert(key, !!original)
          )
          .replace(
            new RegExp(
              `(^|\\s)(\\[[^\\]\\n]+\\]:\\s*<?)\\/media\\/private\\/(${uuid})(\\?variant=original)?(?=[>\\s])`,
              'g'
            ),
            (_, lead, open, key, original) => lead + open + convert(key, !!original)
          );
      return line
        .split(/(`+[^`\n]*`+)/g)
        .map((part, index) => (index % 2 ? part : rewrite(part)))
        .join('');
    })
    .join('\n');
}

export function toEditorMarkdown(markdown: string): string {
  return replaceMarkdownDestinations(
    markdown,
    (key, original) => `/media/private/${key}${original ? '?variant=original' : ''}`
  );
}

export function fromEditorMarkdown(markdown: string): string {
  return replaceMarkdownDestinations(markdown, (key, original) => `media:${key}${original ? '/original' : ''}`);
}
