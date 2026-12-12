/** Grouped private navigation for the workspace sidebar and mobile drawer: [href, label, NavIcon name]. */
export const workspaceNavGroups = [
  {
    label: '工作台',
    items: [
      ['/workspace', '概览', 'home'],
      ['/clippings', '私密收藏', 'bookmark']
    ]
  },
  {
    label: '站点与主题',
    items: [
      ['/workspace/appearance', '外观与主题', 'palette'],
      ['/workspace/settings', '站点设置', 'settings'],
      ['/workspace/services', '服务入口', 'more']
    ]
  },
  {
    label: '系统与安全',
    items: [
      ['/workspace/security', '账号安全', 'shield'],
      ['/workspace/operations', '运行记录', 'activity']
    ]
  }
] satisfies { label: string; items: [string, string, string][] }[];

/** The overview matches only itself; every other entry also owns its sub-pages. */
export function isWorkspaceLinkActive(path: string, href: string): boolean {
  return href === '/workspace' ? path === href : path === href || path.startsWith(`${href}/`);
}

/** Breadcrumb title for the current workspace page. */
export function workspaceTitle(path: string): string {
  return (
    workspaceNavGroups.flatMap((group) => group.items).find(([href]) => isWorkspaceLinkActive(path, href))?.[1] ??
    '工作台'
  );
}
