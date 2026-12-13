import { readSource } from '../helpers/source';
import { describe, expect, it, vi } from 'vitest';
vi.mock('$lib/presentation/format', () => import('../../src/lib/presentation/format'));
vi.mock('$lib/content/public', () => import('../../src/lib/content/public'));
import { statusLabel } from '../../src/lib/components/public/listing-utils';

const listing = readSource('src/lib/components/public/Listing.svelte', 'utf8');
const article = readSource('src/lib/components/public/ArticleList.svelte', 'utf8');
const notes = readSource('src/lib/components/public/NoteGrid.svelte', 'utf8');
const moments = readSource('src/lib/components/public/MomentTimeline.svelte', 'utf8');
const directory = readSource('src/lib/components/public/DirectoryList.svelte', 'utf8');

describe('public listing content shapes', () => {
  it.each([
    ['available', '可用'],
    ['maintenance', '维护中'],
    ['unavailable', '暂不可用'],
    ['retired', '已停用']
  ])('labels the tool state %s as %s', (state, label) => {
    expect(statusLabel(state, 'tool')).toBe(label);
  });
  it('delegates each public collection to a distinct visual component', () => {
    expect(listing).toContain("import ArticleList from './ArticleList.svelte'");
    expect(listing).toContain("import NoteGrid from './NoteGrid.svelte'");
    expect(listing).toContain("import MomentTimeline from './MomentTimeline.svelte'");
    expect(listing).toContain("import DirectoryList from './DirectoryList.svelte'");
    expect(listing).toContain("path==='/tools'||path==='/resources'?'directory':variant");
    expect(listing).toContain("visualVariant==='article'");
    expect(listing).not.toContain('import ContentList');
  });

  it('keeps unique structures and avoids duplicate nested navigation links', () => {
    expect(article).toContain('class="article-list"');
    expect(article).toContain('class="article-link"');
    expect(notes).toContain('class="note-grid"');
    expect(notes).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(moments).toContain('class="moment-timeline"');
    expect(moments).toContain('class="moment-marker"');
    expect(directory).toContain('class="directory-list"');
    expect(directory).toContain('class="directory-external"');
    for (const source of [article, notes, moments, directory]) {
      expect(source).not.toContain('class="content-list"');
      expect(source).not.toContain('card-visual');
    }
  });

  it('keeps touch-sized links and explicit external-link labelling', () => {
    expect(article).toContain('.article-link{display:grid');
    expect(notes).toContain('.note-entry{display:grid');
    expect(moments).toContain('.moment-entry>a{display:grid');
    expect(directory).toContain('min-height:44px');
    expect(directory).toContain('rel="noopener noreferrer"');
    expect(directory).toContain('在新窗口打开');
  });
});
