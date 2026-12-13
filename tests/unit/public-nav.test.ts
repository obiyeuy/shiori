import { describe, expect, it } from 'vitest';
import {
  findPublicSection,
  getAccountLink,
  getCategoryBarLinks,
  getFooterLinks,
  getHeaderExtraLinks,
  getHeaderMoreLinks,
  getHeaderPrimaryLinks,
  getMobileMenuGroups,
  isPublicPathActive,
  type PublicNavContext
} from '../../src/lib/content/public-nav';

const hrefs = (links: { href: string }[]) => links.map((link) => link.href);
const everySurface = (context: PublicNavContext) => [
  ...hrefs(getHeaderPrimaryLinks()),
  ...hrefs(getHeaderMoreLinks(context)),
  ...hrefs(getMobileMenuGroups(context).flatMap((group) => group.links)),
  ...hrefs(getCategoryBarLinks(context)),
  ...hrefs(getFooterLinks(context))
];

describe('public navigation model', () => {
  it('never exposes private clippings or the workspace to anonymous visitors', () => {
    const anonymous = everySurface({ isOwner: false, hasTools: true, hasPublicServices: true });
    expect(anonymous).not.toContain('/clippings');
    expect(anonymous).not.toContain('/workspace');
    expect(anonymous).not.toContain('/login');
    expect(everySurface({ privateOrigin: true })).toContain('/login');
    expect(everySurface({ isOwner: true })).not.toContain('/clippings');
    expect(everySurface({ isOwner: true })).not.toContain('/workspace');
  });

  it('shows clippings and the workspace entry on every menu surface for the owner', () => {
    const owner = { isOwner: true, privateOrigin: true };
    expect(hrefs(getHeaderMoreLinks(owner))).toEqual(expect.arrayContaining(['/clippings', '/workspace']));
    expect(hrefs(getMobileMenuGroups(owner).flatMap((group) => group.links))).toEqual(
      expect.arrayContaining(['/clippings', '/workspace'])
    );
    expect(hrefs(getCategoryBarLinks(owner))).toContain('/clippings');
    expect(hrefs(getFooterLinks(owner))).toContain('/clippings');
    expect(hrefs(getMobileMenuGroups(owner).flatMap((group) => group.links))).not.toContain('/login');
    expect(getAccountLink(owner)).toMatchObject({ href: '/workspace', label: '工作台' });
  });

  it('keeps the established link order on each surface', () => {
    expect(hrefs(getHeaderPrimaryLinks())).toEqual(['/', '/articles', '/notes', '/moments', '/projects', '/games']);
    expect(hrefs(getHeaderExtraLinks({ isOwner: true, privateOrigin: true }))).toEqual([
      '/clippings',
      '/resources',
      '/tags',
      '/collections',
      '/series',
      '/about'
    ]);
    expect(hrefs(getHeaderMoreLinks({ hasTools: true, hasPublicServices: true, privateOrigin: true }))).toEqual([
      '/tools',
      '/services',
      '/resources',
      '/tags',
      '/collections',
      '/series',
      '/about',
      '/login'
    ]);
    expect(
      getMobileMenuGroups({ hasTools: true, hasPublicServices: true, privateOrigin: true }).map((group) => [
        group.label,
        hrefs(group.links)
      ])
    ).toEqual([
      ['内容', ['/', '/articles', '/notes', '/moments', '/projects', '/games', '/tools']],
      ['展示', ['/services', '/search', '/about']],
      ['站点', ['/resources', '/tags', '/collections', '/series', '/login']]
    ]);
    expect(hrefs(getCategoryBarLinks({ isOwner: true, privateOrigin: true, hasPublicServices: true }))).toEqual([
      '/',
      '/articles',
      '/notes',
      '/moments',
      '/projects',
      '/clippings',
      '/games',
      '/services'
    ]);
    expect(hrefs(getFooterLinks({ isOwner: true, privateOrigin: true, hasPublicServices: true }))).toEqual([
      '/articles',
      '/notes',
      '/projects',
      '/games',
      '/clippings',
      '/services',
      '/about',
      '/rss.xml'
    ]);
  });

  it('hides optional tools and services until they exist', () => {
    const bare = everySurface({});
    expect(bare).not.toContain('/tools');
    expect(bare).not.toContain('/services');
  });

  it('matches the homepage exactly and other sections by prefix', () => {
    expect(isPublicPathActive('/', '/')).toBe(true);
    expect(isPublicPathActive('/articles', '/')).toBe(false);
    expect(isPublicPathActive('/articles/hello', '/articles')).toBe(true);
    expect(isPublicPathActive('/articles-old', '/articles')).toBe(false);
  });

  it('labels scene sections, including unlisted ones, without revealing clippings to visitors', () => {
    expect(findPublicSection('/')).toMatchObject({ label: '首页', icon: 'home' });
    expect(findPublicSection('/games/snake')).toMatchObject({ label: '小游戏', icon: 'play' });
    expect(findPublicSection('/updates')).toMatchObject({ label: '全部记录' });
    expect(findPublicSection('/privacy')).toMatchObject({ label: '隐私说明' });
    expect(findPublicSection('/services/x')).toMatchObject({ label: '服务', icon: 'tools' });
    expect(findPublicSection('/clippings/x', { isOwner: true, privateOrigin: true })).toMatchObject({ label: '收藏' });
    expect(findPublicSection('/clippings/x', { isOwner: false })).toBeUndefined();
  });
});
