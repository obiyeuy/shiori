import { expect, it } from 'vitest';
import { buildPublicMetadata } from '../../src/lib/content/metadata';

const site = { siteUrl: 'https://notes.example', identity: { siteName: '好奇手记', intro: '记录正在理解的事。' } };

it('uses the configured site name and intro for page and sharing metadata', () => {
  expect(buildPublicMetadata({ ...site, title: '文章', path: '/articles?page=2' })).toEqual({
    title: '文章 · 好奇手记',
    description: '记录正在理解的事。',
    siteName: '好奇手记',
    canonical: 'https://notes.example/articles?page=2',
    type: 'website',
    image: null
  });
});

it('uses a detail summary and a real public cover without replacing their page address', () => {
  expect(
    buildPublicMetadata({
      ...site,
      title: ' 一篇笔记 ',
      description: ' 内容摘要。 ',
      path: '/notes/example#heading-2',
      type: 'article',
      image: '/media/public/01234567-89ab-4def-8123-456789abcdef'
    })
  ).toEqual({
    title: '一篇笔记 · 好奇手记',
    description: '内容摘要。',
    siteName: '好奇手记',
    canonical: 'https://notes.example/notes/example',
    type: 'article',
    image: 'https://notes.example/media/public/01234567-89ab-4def-8123-456789abcdef'
  });
});

it('omits invented cover images and avoids repeating the site name on the home page', () => {
  expect(buildPublicMetadata({ ...site, path: '/', title: '好奇手记', image: null })).toMatchObject({
    title: '好奇手记',
    canonical: 'https://notes.example/',
    image: null
  });
});

it('provides readable metadata for older identities with blank optional fields', () => {
  const metadata = buildPublicMetadata({
    siteUrl: 'https://notes.example/',
    identity: { siteName: ' ', intro: '' },
    path: '/privacy',
    title: '隐私',
    description: ' '
  });
  expect(metadata).toMatchObject({
    title: '隐私 · 个人综合站',
    siteName: '个人综合站',
    canonical: 'https://notes.example/privacy'
  });
  expect(metadata.description.length).toBeGreaterThan(0);
});

it('keeps canonical URLs on the configured origin and excludes active image URLs', () => {
  expect(
    buildPublicMetadata({ ...site, path: 'https://other.example/notes', image: 'javascript:alert(1)' })
  ).toMatchObject({ canonical: 'https://notes.example/', image: null });
});
