/**
 * Single source of truth for public-site navigation. The header, "more" menu, mobile drawer,
 * category bar and footer all derive their links here so visibility rules (owner-only private
 * clippings, optional tools/services) cannot drift between surfaces.
 */

export type PublicNavLink = {
  href: string;
  label: string;
  /** NavIcon name; footer-only links may omit it. */
  icon: string;
};

export type PublicNavContext = {
  /** Only the signed-in owner may see private clippings and the workspace entry. */
  isOwner?: boolean;
  privateOrigin?: boolean;
  /** Built-in or published tools exist. */
  hasTools?: boolean;
  /** At least one public service entry is configured. */
  hasPublicServices?: boolean;
};

export type PublicMobileGroup = { label: string; links: PublicNavLink[] };

const link = (href: string, label: string, icon: string): PublicNavLink => ({ href, label, icon });

const HOME = link('/', '首页', 'home');
const ARTICLES = link('/articles', '文章', 'articles');
const NOTES = link('/notes', '笔记', 'notes');
const MOMENTS = link('/moments', '动态', 'moments');
const PROJECTS = link('/projects', '作品', 'projects');
const GAMES = link('/games', '小游戏', 'play');
const CLIPPINGS = link('/clippings', '收藏', 'bookmark');
const RESOURCES = link('/resources', '资源', 'resources');
const TAGS = link('/tags', '标签', 'tags');
const COLLECTIONS = link('/collections', '合集', 'series');
const SERIES = link('/series', '系列', 'series');
const ABOUT = link('/about', '关于', 'about');
const TOOLS = link('/tools', '工具', 'tools');
const SERVICES = link('/services', '服务', 'tools');
const SEARCH = link('/search', '搜索', 'search');
const WORKSPACE = link('/workspace', '工作台', 'settings');
const LOGIN = link('/login', '登录', 'settings');
const RSS = link('/rss.xml', 'RSS', 'articles');

const CONTENT_LINKS = [HOME, ARTICLES, NOTES, MOMENTS, PROJECTS, GAMES];

/** Route prefixes that are labelled in the scene banner but never listed in a menu. */
const UNLISTED_SECTIONS = [link('/updates', '全部记录', 'articles'), link('/privacy', '隐私说明', 'articles')];

/** Content sections shown inline in the desktop header (search is appended separately). */
export function getHeaderPrimaryLinks(): PublicNavLink[] {
  return [...CONTENT_LINKS];
}

/** Secondary site sections; private clippings appear only for the owner. */
export function getHeaderExtraLinks({
  isOwner = false,
  privateOrigin = false
}: PublicNavContext = {}): PublicNavLink[] {
  return [...(isOwner && privateOrigin ? [CLIPPINGS] : []), RESOURCES, TAGS, COLLECTIONS, SERIES, ABOUT];
}

/** Entry that signs the visitor in, or opens the workspace for the owner. */
export function getAccountLink({
  isOwner = false,
  privateOrigin = false
}: PublicNavContext = {}): PublicNavLink | null {
  return privateOrigin ? (isOwner ? WORKSPACE : LOGIN) : null;
}

function accountLinks(context: PublicNavContext): PublicNavLink[] {
  const account = getAccountLink(context);
  return account ? [account] : [];
}

/** Desktop "更多" dropdown: optional tools/services, the extra sections, then the account entry. */
export function getHeaderMoreLinks(context: PublicNavContext = {}): PublicNavLink[] {
  return [
    ...(context.hasTools ? [TOOLS] : []),
    ...(context.hasPublicServices ? [SERVICES] : []),
    ...getHeaderExtraLinks(context),
    ...accountLinks(context)
  ];
}

/** Grouped links for the phone menu: content, showcase and site/account. */
export function getMobileMenuGroups(context: PublicNavContext = {}): PublicMobileGroup[] {
  return [
    { label: '内容', links: [...CONTENT_LINKS, ...(context.hasTools ? [TOOLS] : [])] },
    { label: '展示', links: [...(context.hasPublicServices ? [SERVICES] : []), SEARCH, ABOUT] },
    {
      label: '站点',
      links: [...getHeaderExtraLinks(context).filter((item) => item !== ABOUT), ...accountLinks(context)]
    }
  ];
}

/** Horizontal category strip above listing/detail content; "关于我" is rendered as a trailing pill. */
export function getCategoryBarLinks({
  isOwner = false,
  privateOrigin = false,
  hasPublicServices = false
}: PublicNavContext = {}) {
  return [
    HOME,
    ARTICLES,
    NOTES,
    MOMENTS,
    PROJECTS,
    ...(isOwner && privateOrigin ? [CLIPPINGS] : []),
    GAMES,
    ...(hasPublicServices ? [SERVICES] : [])
  ];
}

export const CATEGORY_BAR_ABOUT: PublicNavLink = link('/about', '关于我', 'about');

/** Compact footer navigation. */
export function getFooterLinks({
  isOwner = false,
  privateOrigin = false,
  hasPublicServices = false
}: PublicNavContext = {}) {
  return [
    ARTICLES,
    NOTES,
    PROJECTS,
    GAMES,
    ...(isOwner && privateOrigin ? [CLIPPINGS] : []),
    ...(hasPublicServices ? [SERVICES] : []),
    ABOUT,
    RSS
  ];
}

/** Whether `path` is `href` itself or one of its descendants; the homepage only matches exactly. */
export function isPublicPathActive(path: string, href: string): boolean {
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`);
}

/** Finds the section that owns `path`, used for the scene banner label and icon. */
export function findPublicSection(path: string, context: PublicNavContext = {}): PublicNavLink | undefined {
  return [...CONTENT_LINKS, ...getHeaderExtraLinks(context), TOOLS, SERVICES, SEARCH, ...UNLISTED_SECTIONS].find(
    (item) => isPublicPathActive(path, item.href)
  );
}
