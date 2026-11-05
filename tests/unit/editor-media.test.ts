import { describe, expect, it } from 'vitest';
import { fromEditorMarkdown, toEditorMarkdown } from '../../src/lib/editor/media';

const id = '38631485-3946-4c6e-941d-e64047e70a6e';
describe('editor media references', () => {
  it('displays private media while retaining the original reference on save', () => {
    const source = `![封面](media:${id})\n[原图](media:${id}/original)`;
    const display = toEditorMarkdown(source);
    expect(display).toContain(`/media/private/${id}`);
    expect(display).toContain('?variant=original');
    expect(fromEditorMarkdown(display)).toBe(source);
  });
  it('keeps ordinary links and prose unchanged', () => {
    const source = '## 标题\n\n**粗体** [文档](https://example.com/docs)';
    expect(toEditorMarkdown(source)).toBe(source);
    expect(fromEditorMarkdown(source)).toBe(source);
  });
  it('preserves media URLs in prose and code while converting real destinations', () => {
    const literal = `media:${id} /media/private/${id}\n\n\`![demo](media:${id})\`\n\n\`\`\`md\n![demo](media:${id})\n/media/private/${id}\n\`\`\``;
    expect(toEditorMarkdown(literal)).toBe(literal);
    expect(fromEditorMarkdown(literal)).toBe(literal);
    const source = `[photo][img]\n\n[img]: <media:${id}> "photo"\n\n![media:${id}](media:${id})`;
    const display = toEditorMarkdown(source);
    expect(display).toContain(`[img]: </media/private/${id}>`);
    expect(display).toContain(`![media:${id}](/media/private/${id})`);
    expect(fromEditorMarkdown(display)).toBe(source);
  });
});
