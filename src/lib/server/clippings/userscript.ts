import original from '../../assets/userscripts/discourse-saver-original.txt?raw';
import extension from '../../assets/userscripts/personal-site-extension.txt?raw';
export function personalSiteUserscript(origin: string) {
  const site = new URL(origin);
  if (!['http:', 'https:'].includes(site.protocol) || site.username || site.password) throw new Error('站点地址无效');
  let script = original
    .replace(
      '// @name         Discourse Saver (油猴版 · Raw 特别版)',
      '// @name         Discourse Saver · 个人站收藏版'
    )
    .replace('// @namespace    https://github.com/discourse-saver', '// @namespace    personal-site/discourse-saver')
    .replace('// @version      5.6.0-raw', '// @version      5.6.0-personal.1')
    .replace(
      /^\/\/ @description.*$/m,
      '// @description  在原页面保存 Discourse 帖子到个人站，图片转存站点图床，支持 Markdown 导出及原有保存目标。'
    )
    .replace(/^\/\/ @(?:downloadURL|updateURL).*\r?\n/gm, '');
  const integration = extension.replace('__PERSONAL_SITE_ORIGIN__', JSON.stringify(site.origin));
  const marker = '  const UIModule = (function() {';
  if (!script.includes(marker)) throw new Error('上游脚本结构已变化，请核对集成位置');
  script = script.replace(marker, integration + '\n\n' + marker);
  const menu = "      GM_registerMenuCommand('⚙️ 设置', showSettingsPanel);";
  if (!script.includes(menu)) throw new Error('上游脚本菜单结构已变化');
  script = script.replace(
    menu,
    `      GM_registerMenuCommand('个人站设置与配对', PersonalSiteModule.showSettings);
      GM_registerMenuCommand('仅保存到个人站', () => PersonalSiteModule.save(null));
      GM_registerMenuCommand('保存指定楼层到个人站', PersonalSiteModule.saveSelected);
      GM_registerMenuCommand('导出 Markdown', () => PersonalSiteModule.exportMarkdown(null));
${menu}`
  );
  // The floating button and its floor selector use the personal-site target. Existing named targets remain available.
  script = script
    .replace(/SaveModule\.save\(null\);/g, 'PersonalSiteModule.save(null);')
    .replace(
      'SaveModule.save(floors[0] === 1 ? null : String(floors[0]));',
      'PersonalSiteModule.save(floors[0] === 1 ? [1] : String(floors[0]));'
    )
    .replace('SaveModule.save(floors);', 'PersonalSiteModule.save(floors);');
  script = script
    .replace('💾 保存整个帖子', '保存到个人站（按默认范围）')
    .replace("btn.title = '保存帖子（长按更多选项）';", "btn.title = '保存到个人站（长按选择楼层）';");
  // Supplied code logs its complete configuration; keep reusable credentials out of debug output.
  script = script
    .replace("console.log('[Discourse Saver] 配置:', config);", "console.log('[Discourse Saver] 保存目标已加载');")
    .replace(/console\.log\(`\[Discourse Saver\] Config\.get\('\$\{key\}'\) = '\$\{value\}'`\);/g, '')
    .replace(/console\.log\(`\[Discourse Saver\] Config\.set\('\$\{key\}', '\$\{value\}'\)`\);/g, '');
  return script;
}
