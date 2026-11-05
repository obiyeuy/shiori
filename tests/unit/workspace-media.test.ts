import { compactSource, readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readSource(resolve(process.cwd(), 'src/routes/workspace/media/+page.svelte'), 'utf8');

describe('workspace media accessibility', () => {
  it('exposes upload progress and feedback to assistive technology', () => {
    expect(source).toContain('aria-busy={busy}');
    expect(source).toContain('aria-describedby="media-feedback"');
    expect(source).toContain('aria-atomic="true"');
    expect(source).toContain("messageRole==='alert'?'assertive':'polite'");
    expect(source).toContain('正在处理媒体，请稍候。');
  });

  it('keeps retry, refresh, pagination, and empty states usable on touch screens', () => {
    expect(source).toContain('class="action-link"');
    expect(source).toContain('class="retry-button"');
    expect(source).toContain('<Pagination class="media-pagination" label="图片分页"');
    expect(source).toContain('class="empty-state" role="status"');
    expect(source).toContain('.upload-panel button,.action-link,.retry-button{min-height:44px}');
    expect(readSource(resolve(process.cwd(), 'src/lib/components/ui/Pagination.svelte'), 'utf8')).toContain(
      'min-height:44px'
    );
  });

  it('renders an image-first thumbnail grid with an accessible detail dialog', () => {
    expect(source).toContain('aria-label="图片列表"');
    expect(source).toContain('class="media-tile"');
    expect(source).not.toContain('media-tile-copy');
    expect(source).toContain('loading="lazy"');
    expect(source).toContain('class="media-detail-dialog"');
    expect(source).toContain('aria-label="关闭媒体详情"');
    expect(source).toContain('function handleDetailClose');
    expect(source).toContain('媒体键');
    expect(source).toContain('function mediaColumns()');
    expect(source).toContain('class="media-masonry-column"');
    expect(source).toContain(
      '.media-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;align-items:start}'
    );
    expect(source).toContain('class="media-filters"');
    expect(source).toContain('name="usage"');
    expect(source).toContain('name="minWidth"');
    expect(source).not.toContain('media-tile-caption');
    expect(source).not.toContain('media-tile-badge');
    expect(source).toContain('.media-tile{position:relative;display:block;width:100%;margin:0');
    expect(source).toContain('.media-tile img{display:block;width:100%;height:auto;object-fit:contain');
    expect(source).toContain('@media(max-width:420px){.media-grid{grid-template-columns:1fr;gap:8px}');
  });

  it('refreshes the library tile and open detail after a successful retry', () => {
    expect(source).toContain(
      compactSource("import {mergeMediaRetry,type MediaItem} from '$lib/components/media/retry-state';")
    );
    expect(source).toContain('let mediaItems=$state<MediaItem[]>([]);');
    expect(source).toContain(compactSource('$effect(()=>{mediaItems=data.items as MediaItem[];});'));
    expect(source).toContain('const next=mergeMediaRetry(mediaItems,selectedItem,key,result);');
    expect(source).toContain('mediaItems=next.items;');
    expect(source).toContain('selectedItem=next.selected;');
    expect(source).toContain(compactSource('{#each mediaColumns() as column}'));
  });
});
