import { expect, it } from 'vitest';
import ArticleList from '$lib/components/public/ArticleList.svelte';
import ContentList from '$lib/components/public/ContentList.svelte';
import SceneBanner from '$lib/components/public/SceneBanner.svelte';
import type { PublicCard } from '$lib/content/public';
import { render } from '../helpers/render';

const items: PublicCard[] = Array.from({ length: 4 }, (_, index) => ({
  content_id: `article/${index}`,
  version_id: String(index),
  type: 'article',
  slug: `story-${index}`,
  title: `公开记录 ${index}`,
  summary: '记录文字',
  payload: { coverUrl: '/content-assets/articles/story/cover.jpg?v=' + 'a'.repeat(24) },
  published_at: '2026-01-01',
  first_published_at: '2026-01-01',
  rss_id: String(index),
  reading_minutes: 1
}));
it('discovers visible cover rows eagerly in both homepage rails and article lists, leaving later rows lazy', () => {
  for (const component of [ContentList, ArticleList]) {
    const view = render(component, { items });
    const images = [...view.querySelectorAll('img')];
    expect(images.map((image) => image.loading)).toEqual(['eager', 'eager', 'lazy', 'lazy']);
    expect(
      images.every(
        (image) => image.src.includes('w=480') && image.srcset.includes('w=360') && image.decoding === 'async'
      )
    ).toBe(true);
  }
  const belowFold = render(ContentList, { items, eagerCount: 0 });
  expect([...belowFold.querySelectorAll('img')].every((image) => image.loading === 'lazy')).toBe(true);
});
it('preloads the same responsive Hero selected by the picture element without a hidden duplicate background', () => {
  const view = render(SceneBanner, {
    siteName: '测试站点',
    mode: 'home',
    themeBanner: { src: '/images/makeine-img_visual03.jpg', mobileSrc: '/images/chihiro-night.webp' }
  });
  const hero = view.querySelector('picture img')!;
  expect(hero.getAttribute('fetchpriority')).toBe('high');
  expect(hero.getAttribute('loading')).toBe('eager');
  const links = [...document.head.querySelectorAll('link[rel="preload"][as="image"]')];
  const desktop = links.find((link) => link.getAttribute('media') === '(min-width:768px)')!;
  const mobile = links.find((link) => link.getAttribute('media') === '(max-width:767px)')!;
  expect(desktop.getAttribute('imagesrcset')).toBe(hero.getAttribute('srcset'));
  expect(mobile.getAttribute('imagesrcset')).toBe(view.querySelector('picture source')!.getAttribute('srcset'));
  expect(desktop.getAttribute('imagesizes')).toBe('100vw');
  expect(view.querySelector('.atmosphere')).toBeNull();
});
