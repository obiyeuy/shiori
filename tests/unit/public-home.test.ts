import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';

const scene=readFileSync('src/lib/components/public/SceneBanner.svelte','utf8');
const layout=readFileSync('src/lib/components/public/PublicLayout.svelte','utf8');
const list=readFileSync('src/lib/components/public/ContentList.svelte','utf8');

describe('homepage visual and interaction baseline',()=>{
 it('keeps a visible homepage heading in the scene banner',()=>{
  expect(scene).toContain('保持好奇，');
  expect(scene).toContain('让热爱');
  expect(scene).toContain('慢慢生长。');
  expect(scene).toContain('class="home-title"');
  expect(scene).toContain('home-title-float');
  expect(scene).toContain('lineTransitioning');
  expect(scene).toContain('animation-play-state:paused');
  expect(scene).toContain('home-title-text');
  expect(scene).toContain('font-size:clamp(1.55rem,3.2vw,2.8rem)');
  expect(scene).not.toContain('往下看看');
  expect(scene).toContain('prefers-reduced-motion:reduce');
  expect(scene).not.toContain('centerOut');
  expect(scene).toContain('typedLine');
  expect(scene).toContain('typedText');
  expect(scene).toContain('slice(0,step).join');
  expect(scene).not.toContain('visibleIndices');
  expect(scene).not.toContain('charVisible');
  expect(scene).toContain('typing-caret');
  expect(scene).toContain('home-title-stage');
  expect(scene).toContain('second-line-active');
  expect(scene).toContain('setTimeout(typeNext');
 });
 it('provides a clear public login entry and grouped mobile navigation',()=>{
  expect(layout).toContain('href="/login"');
  expect(layout).toContain('内容');
  expect(layout).toContain('站点');
 });
 it('returns focus to menu triggers and exposes empty content state',()=>{
  expect(layout).toContain('menuButton?.focus()');
  expect(layout).toContain('colorButton?.focus()');
  expect(list).toContain('role="status"');
 });
 it('uses an open editorial rhythm for articles and projects',()=>{
  expect(list).toContain('.article.content-list,.home.content-list,.featured.content-list');
  expect(list).toContain('.projects.content-list{border-top');
  expect(list).toContain('.project-cover{');
  expect(list).not.toContain('grid-template-columns:repeat(3,minmax(0,1fr))');
 });
 it('keeps project metadata in a stable archive structure',()=>{
  expect(list).toContain('class="project-meta"');
  expect(list).toContain('class="project-body"');
  expect(list).toContain('class="project-footer"');
  expect(list).toContain('class="project-index"');
  expect(list).toContain('aria-hidden="true"');
  expect(list.indexOf('<span class="project-index"') < list.indexOf('<div class="project-body"')).toBe(true);
  expect(list).toContain('grid-template-columns:2.75rem minmax(0,1fr) auto');
  expect(list).toContain('max-width:720px;margin-inline:auto');
 });
  it('uses one shared content rail across homepage and listing pages',()=>{
  expect(layout).toContain('.search-shell,.listing-shell{grid-template-columns:220px minmax(0,1fr)}');
  expect(layout).toContain('.listing-shell .context-column{display:none}');
  expect(layout).not.toContain('minmax(0,920px)');
  const listing=readFileSync('src/lib/components/public/Listing.svelte','utf8');
  expect(listing).toContain('.listing{max-width:1080px');
  expect(listing).toContain('.listing :global(.content-list){max-width:none}');
  expect(listing).not.toContain('.listing.projects-page{max-width:720px');
  const home=readFileSync('src/routes/(public)/+page.svelte','utf8');
  expect(home).toContain('.latest,.content-section{max-width:none');
  expect(home.match(/fullWidth/g)?.length).toBe(4);
  expect(home).not.toContain('往下看看');
  expect(layout).toContain('.home-shell{grid-template-columns:220px minmax(0,1fr) 210px}');
  expect(list).toContain('.home.content-list{max-width:none}');
  const about=readFileSync('src/routes/(public)/about/+page.svelte','utf8');
  expect(about).toContain('.about-page{max-width:1080px');
 });
});
