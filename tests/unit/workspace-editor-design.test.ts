import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = () => readSource(resolve(process.cwd(), 'src/routes/workspace/content/[id]/edit/+page.svelte'), 'utf8');

describe('workspace editor visual structure', () => {
  it('exposes a focused editor workspace hierarchy', () => {
    const page = source();
    expect(page).toContain('class="editor-header"');
    expect(page).toContain('class="editor-canvas"');
    expect(page).toContain('class="editor-section-label"');
    expect(page).toContain('class="settings panel"');
    expect(page).toContain('即时渲染编辑');
    expect(page).not.toContain('MarkdownPreview');
  });

  it('keeps the writing surface readable over the atmospheric background', () => {
    const page = source();
    expect(page).toContain('.editor-canvas');
    expect(page).toContain('.source-card');
    expect(page).toContain('class="source-card"');
    expect(page).toContain('直接输入 Markdown，标题、表格和代码会在原位排版');
  });

  it('gives content settings a readable responsive side rail', () => {
    const page = source();
    expect(page).toContain('class="settings panel" aria-label="内容设置"');
    expect(page).toContain('class="settings-intro"');
    expect(page).toContain('class="settings-grid core-fields"');
    expect(page).toContain('.layout{display:grid;grid-template-columns:minmax(0,1fr);gap:28px');
    expect(page).toContain(
      '.core-fields{grid-template-columns:repeat(12,minmax(0,1fr));gap:14px 16px;align-items:start;grid-auto-rows:max-content}'
    );
    expect(page).toContain('.settings{position:static');
    expect(page).not.toContain('minmax(320px,380px)');
    expect(page).toContain('class="slug-field"');
    expect(page).toContain('class="summary-field"');
    expect(page).toContain('class="cover-field media-field"');
    expect(page).toContain('class="settings-meta-row"');
    expect(page).toContain('class="picker-dialog media-dialog"');
    expect(page).toContain('class="media-card"');
    expect(page).toContain('class="selected-media-thumb"');
    expect(page).toContain('mediaMimeFilter');
    expect(page).toContain('mediaAuthFilter');
    expect(page).toContain('mediaCategoryFilter');
    expect(page).toContain('媒体用途');
    expect(page).toContain('可多选');
    expect(page).toContain('class="media-filters"');
    expect(page).toContain('class="media-results-meta"');
    expect(page).toContain('<option value="image/jpeg">JPEG</option>');
    expect(page).toContain('<option value="authorized">已授权</option>');
    expect(page).toContain('<option value="name">文件名</option>');
    expect(page).toContain('class="tag-summary"');
    expect(page).toContain('class="picker-dialog tag-dialog"');
    expect(page).toContain('class="tag-options"');
    expect(page).toContain('function mediaColumns');
    expect(page).toContain('class="media-masonry-column"');
    expect(page).toContain(
      '.media-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));height:min(40vh,360px);max-height:none;overflow-y:auto;overflow-x:hidden'
    );
    expect(page).toContain('function handleMediaDialogClose');
    expect(page).toContain('onclose={handleMediaDialogClose}');
    expect(page).toContain('class="media-selection-shell"');
    expect(page).toContain('class="selected-media media-selection-trigger"');
    expect(page).not.toContain('class="media-actions"');
    expect(page).toContain('.media-card{padding:0;border:0');
    expect(page).toContain('.media-dialog{max-height:min(88dvh,860px);overflow-y:auto');
  });

  it('explains that uploaded media belongs to the body content', () => {
    const upload = readSource(resolve(process.cwd(), 'src/lib/components/media/Upload.svelte'), 'utf8');
    expect(upload).toContain('aria-label="正文媒体"');
    expect(upload).toContain('<h3>正文媒体</h3>');
    expect(upload).toContain('发布封面请在上方单独选择');
    expect(upload).toContain('function handleDrop');
    expect(upload).toContain('class="upload-dropzone"');
    expect(upload).toContain('class="upload-status"');
    expect(upload).toContain('class="uploaded-media"');
    expect(upload).toContain('class="upload-insert"');
    expect(upload).toContain("item.state!=='ready'");
  });

  it('keeps the media picker image-first with a separate large preview', () => {
    const page = source();
    expect(page).toContain('function openMediaPreview');
    expect(page).toContain('class="media-lightbox"');
    expect(page).toContain('aria-label="预览封面图片"');
    expect(page).toContain('onclick={closeMediaPreview}');
    expect(page).toContain('onclick={usePreviewAsCover}');
    expect(page).toContain('使用此封面');
    expect(page).toContain('.media-card-image img{height:auto;aspect-ratio:auto;object-fit:contain}');
    expect(page).toContain('.media-lightbox img{display:block;max-width:100%;max-height:calc(100% - 74px)');
    expect(page).not.toContain('<strong>{item.name}</strong>');
    expect(page).not.toContain('<small>{item.mime} · {mediaLabel(Number(item.bytes))}</small>');
    expect(page).not.toContain('class="media-card-state"');
  });
});
