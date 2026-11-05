import { describe, it, expect } from 'vitest';
import {
  decorateHeadings,
  extractHeadings,
  readingProgress,
  uniqueNavigation
} from '../../../src/lib/components/public/reading-context';

describe('reading context', () => {
  it('extracts headings and gives duplicate titles stable ids', () => {
    expect(extractHeadings('<h2>Intro</h2><h3>Intro</h3><h2>No <em>HTML</em></h2>')).toEqual([
      { level: 2, text: 'Intro', id: 'intro' },
      { level: 3, text: 'Intro', id: 'intro-2' },
      { level: 2, text: 'No HTML', id: 'no-html' }
    ]);
  });
  it.each([
    {
      html: '<h2>Intro</h2><h3>Intro</h3><h2>Intro 2</h2><h2>Intro</h2>',
      ids: ['intro', 'intro-2', 'intro-2-2', 'intro-3']
    },
    { html: '<h2>Intro</h2><h2>Intro 2</h2><h3>Intro</h3>', ids: ['intro', 'intro-2', 'intro-3'] },
    { html: '<h2>入门</h2><h3>入门</h3><h2>入门 2</h2>', ids: ['入门', '入门-2', '入门-2-2'] }
  ])('keeps each outline link tied to a unique heading for $html', ({ html, ids }) => {
    const decorated = decorateHeadings(html);
    expect(extractHeadings(html).map((heading) => heading.id)).toEqual(ids);
    expect([...decorated.matchAll(/<h[23] id="([^"]+)"/g)].map((match) => match[1])).toEqual(ids);
    expect(extractHeadings(decorated).map((heading) => heading.id)).toEqual(ids);
  });
  it('does not let an empty heading take the next outline target', () => {
    const html = '<h2> </h2><h3><em></em></h3><h2>Section</h2><h3>Section</h3>';
    expect(extractHeadings(html).map((heading) => heading.id)).toEqual(['section', 'section-2']);
    expect(decorateHeadings(html)).toBe(
      '<h2> </h2><h3><em></em></h3><h2 id="section">Section</h2><h3 id="section-2">Section</h3>'
    );
  });
  it.each([
    {
      html: '<h1 id="heading-1">Top</h1><h2>Heading 1</h2>',
      expected: '<h1 id="heading-1">Top</h1><h2 id="heading-1-2">Heading 1</h2>'
    },
    {
      html: '<h4 id="section">Other section</h4><h2>Section</h2>',
      expected: '<h4 id="section">Other section</h4><h2 id="section-2">Section</h2>'
    }
  ])('avoids IDs already used by non-outline headings', ({ html, expected }) => {
    expect(decorateHeadings(html)).toBe(expected);
    expect(extractHeadings(html).map((heading) => heading.id)).toEqual([expected.match(/<h2 id="([^"]+)"/)?.[1]]);
  });
  it('removes an existing anchor from an empty outline heading', () => {
    const html = '<h2 id="section"> </h2><h2>Section</h2>';
    expect(decorateHeadings(html)).toBe('<h2> </h2><h2 id="section">Section</h2>');
  });
  it('omits progress for short or invalid reading ranges and clamps bounds', () => {
    expect(readingProgress(10, 10, 10)).toBe(null);
    expect(readingProgress(20, 100, 100)).toBe(100);
    expect(readingProgress(0, 100, 50)).toBe(50);
  });
  it('removes current and duplicate navigation items', () => {
    const a = { content_id: 'a', type: 'article', slug: 'a', title: 'A', summary: '' };
    expect(uniqueNavigation('a', [a, { ...a, slug: 'a-copy' }])).toEqual([]);
  });
});
