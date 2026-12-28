"""Generate UI-first, complete Unicode shards; requires fonttools[woff].

Run from the repository root via:
  uv run --with 'fonttools[woff]' scripts/subset-fonts.py
No source fonts or previous v1 outputs are removed.
"""
import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import hashlib
from io import BytesIO
import json
import os
import re
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
DEST = ROOT / "static/fonts/wenkai-v2"
URL_PREFIX = "/fonts/wenkai-v2"
CSS = ROOT / "src/lib/components/ui/fonts.css"
MANIFEST = DEST / "manifest.json"
FONT_SOURCES = ROOT / "assets/font-sources"
SOURCES = {400: "LXGWWenKai-Regular.ttf", 700: "LXGWWenKai-Medium.ttf"}

# High-frequency modern Simplified Chinese characters (ranked roughly by general corpus usage)
# so even brand-new articles hit compact ~35KB shards instead of 300KB codepoint-sorted blocks.
COMMON_FREQ_CHARS = (
    "的一是不了人我在有他这为之大来以个中上们到说国和地也子时道出而要于就下得可你年生"
    "自会那后能对着事其里所去行过家十用发天如然作方成者多日都三小军二无同么经法当起与"
    "好看学进种将还分此心前面又定见只主没公从知现分本长些已把回最两意体但因由情机点实"
    "手间老外明走高话想门问力很特并向理表重正新什水相西动十全才开高通部名给等感头化位"
    "文第样被体真活原果放度常次打更入做各关物变美加月数论制先结利比把报指量期身电光太"
    "使应教展直空题快内反认条义相声气山清记便设色解流白接难式交提即它任清品格系海确记"
    "平运件万立强少几总风场拉信受听员边达切张转界至管传证算步选极该带决特合则许思专程"
    "领统区保造联论每单及非观据图展形拉林收究片改容市确权装写读记创网码页站文笔记动品"
    "工工具资资源收收藏录简介搜搜索标标签系系列更更新登登录主主题背背景配配置版版本服服"
    "务备备份同同步部部署服服务器镜镜像容容器端端口网网络连连接访访问权权限密密码安安全"
    "加加载缓缓存优优化性性能显显示字字体样样式布布局响响应移移动桌桌面屏屏幕截截图原原"
    "图链链接路路径目目录文文件夹推推送提提交仓仓库分分支回回滚日日志状状态错错误检检查"
    "验验证测测试构构建打打包运运行停停止重重启刷刷新导导出导导入迁迁移保保存编编辑删删"
    "除新新建复复制粘粘贴查查看展展开收收起切切换选选择默默认自自动手手动开开启关关闭"
    "支支持兼兼容稳稳定快快速轻轻量简简洁清清晰美美观舒舒适流流畅精精选推推荐热热门最最"
    "近全全部按按照排排序筛筛选分分类归归档评评论留留言分分享关关于联联系友友链播播放暂"
    "暂停音音乐歌歌曲列列表游游戏欢欢迎留留白光光影故故事日日常思思考学学习记记录灵灵感"
    "积积累成成长探探索实实践经经验总总结复复盘方方法思思路逻逻辑结结构框框架模模型算算"
    "法数数据节节点流流程步步骤参参数效效果质质量速速度内内存磁磁盘空空间流流量带带宽延"
    "延迟响响应码错误警警告提提示说说明注注意建建议问问题解解决排排查原原因方方案对对比"
    "优缺点取舍选型实操教教程入入门进进阶指指南手手册清清单示示例代代码脚脚本命命令终终"
    "端窗窗口菜菜单按按钮表表单输输入提提交返返回跳跳转重重定向态状态码标标题摘摘要正正"
    "文封封面插插画图图标头头像卡卡片侧侧栏导导航页页脚弹弹窗折折叠展展示预预览亮亮色暗"
    "暗色深深色浅浅色跟跟随系系统蓝蓝调晴晴空黄黄昏夜夜色千千寻夏夏末午午后余余韵风风景"
)


def ranges(points):
    result = []
    for point in sorted(points):
        if result and point == result[-1][1] + 1:
            result[-1][1] = point
        else:
            result.append([point, point])
    return ",".join(f"U+{a:X}" + (f"-{b:X}" if a != b else "") for a, b in result)


def collect_corpus_counts():
    counts = Counter()
    scan_roots = [ROOT / "src"]
    content_repo = Path(os.environ.get("SITE_CONTENT_DIR", ROOT.parent / "personal-site-content"))
    if content_repo.is_dir():
        scan_roots.append(content_repo)
    for base in scan_roots:
        for path in sorted(base.rglob("*")):
            if not path.is_file():
                continue
            if path.suffix not in {".ts", ".svelte", ".css", ".md"}:
                continue
            if any(part.startswith(".") for part in path.relative_to(base).parts):
                continue
            try:
                text = path.read_text(encoding="utf-8", errors="ignore")
            except OSError:
                continue
            for ch in text:
                cp = ord(ch)
                if 0x3400 <= cp <= 0x9FFF:
                    counts[cp] += 1
    return counts


def preview_points():
    # Titles and summaries actually displayed on cards belong with the shared UI, not with
    # the long article bodies. Limit this tier to recent public documents so it stays compact.
    content = Path(os.environ.get("SITE_CONTENT_DIR", ROOT.parent / "personal-site-content"))
    previews = []
    for section in ["articles", "notes", "moments", "projects", "tools", "resources"]:
        for path in sorted((content / section).rglob("*.md")):
            text = path.read_text(encoding="utf-8", errors="ignore")
            if not text.startswith("---\n"):
                continue
            front = text.split("---", 2)[1]
            if re.search(r"^draft:\s*true\s*$", front, re.M):
                continue
            date = re.search(r"^date:\s*(.*)$", front, re.M)
            summary = " ".join(re.findall(r"^(?:title|summary|description|tags):\s*(.*)$", front, re.M))
            previews.append((date[1] if date else "", str(path), summary))
    return {ord(c) for _, _, text in sorted(previews, reverse=True)[:24] for c in text if ord(c) >= 0x20}


def generate_weight(weight):
    source = FONT_SOURCES / SOURCES[weight]
    font = TTFont(source)
    remaining = set(font.getBestCmap())
    counts = collect_corpus_counts()
    groups = []

    def take(points, size):
        unique = []
        seen = set()
        for p in points:
            if p in remaining and p not in seen:
                seen.add(p)
                unique.append(p)
        for start in range(0, len(unique), size):
            group = unique[start:start + size]
            groups.append(group)
            remaining.difference_update(group)

    # Keep the shell, page controls and frequently used Hanzi together. Tiny corpus-ranked
    # shards scatter one heading across many downloads, doubled again for the second weight.
    ui_paths = sorted((ROOT / "src/lib/components/public").glob("*.svelte"))
    ui_paths += sorted((ROOT / "src/lib/content").glob("public*.ts"))
    ui_paths += [ROOT / "src/lib/config/site.json", ROOT / "src/lib/theme/packs.ts"]
    ui_points = {ord(c) for path in ui_paths for c in path.read_text() if ord(c) >= 0x20}
    common = list(dict.fromkeys(ord(c) for c in COMMON_FREQ_CHARS))[:256]
    core = ui_points | preview_points() | set(common) | {p for p, _ in counts.most_common(256)}
    core |= {p for p in remaining if (0x0020 <= p <= 0x007E)
             or (0x2000 <= p <= 0x206F) or (0x3000 <= p <= 0x303F) or (0xFF00 <= p <= 0xFF65)}
    take(sorted(core), 2048)
    core_groups = len(groups)
    # Keep the rest complete and disjoint, with enough glyphs per request for article reading.
    take(sorted(p for p in remaining if 0x3040 <= p <= 0x30FF), 256)
    take([p for p, _ in counts.most_common()], 384)
    take([ord(c) for c in COMMON_FREQ_CHARS], 384)

    # 5. Remaining GB2312 Level-1 Hanzi (3,755 chars) in 160-glyph shards (~55KB each)
    gb_l1 = set()
    for lead in range(0xB0, 0xD8):
        for trail in range(0xA1, 0xFF):
            try:
                gb_l1.add(ord(bytes([lead, trail]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    take(sorted(gb_l1), 160)

    # 6. Remaining GB2312 Level-2 Hanzi in 256-glyph shards
    gb_l2 = set()
    for lead in range(0xD8, 0xF8):
        for trail in range(0xA1, 0xFF):
            try:
                gb_l2.add(ord(bytes([lead, trail]).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    take(sorted(gb_l2), 256)

    # 7. Remaining rare / extended glyphs in 512-glyph shards so fonts.css stays lean
    take(sorted(remaining), 512)

    entries = []
    for index, points in enumerate(groups):
        selected = TTFont(source, recalcTimestamp=False)
        options = subset.Options()
        options.flavor = "woff2"
        options.recalc_timestamp = False
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes=points)
        subsetter.subset(selected)
        selected.flavor = "woff2"
        output = BytesIO()
        selected.save(output)
        body = output.getvalue()
        digest = hashlib.sha256(body).hexdigest()[:12]
        name = f"{weight}-{digest}.woff2"
        (DEST / name).write_bytes(body)
        entries.append({"file": name, "weight": weight, "group": "core" if index < core_groups else "extended", "points": sorted(points), "bytes": len(body)})
    return entries


def verify(entries):
    for weight, source in SOURCES.items():
        expected = set(TTFont(FONT_SOURCES / source).getBestCmap())
        seen = set()
        for entry in (e for e in entries if e["weight"] == weight):
            actual = set(TTFont(DEST / entry["file"]).getBestCmap())
            assert actual == set(entry["points"]), entry["file"]
            assert not seen.intersection(actual), "Overlapping unicode ranges"
            seen.update(actual)
        assert seen == expected, f"Incomplete coverage for weight {weight}"
        print(f"weight {weight}: {len(seen)} codepoints, complete disjoint coverage")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify", action="store_true")
    parser.add_argument("--css-only", action="store_true")
    args = parser.parse_args()
    if args.verify or args.css_only:
        entries = json.loads(MANIFEST.read_text())["shards"]
    else:
        DEST.mkdir(parents=True, exist_ok=True)
        with ProcessPoolExecutor(max_workers=2) as executor:
            entries = [entry for group in executor.map(generate_weight, SOURCES) for entry in group]
    if not args.verify:
        CSS.write_text(
            "/* Generated by scripts/subset-fonts.py (UI-first); complete local LXGW WenKai coverage. */\n"
            + "\n".join(
                f"@font-face{{font-family:'LXGW WenKai';src:url('{URL_PREFIX}/{e['file']}') format('woff2');font-style:normal;font-weight:{e['weight']};font-display:swap;unicode-range:{ranges(e['points'])}}}"
                for e in entries
            )
            + "\n"
        )
        MANIFEST.write_text(
            json.dumps({"generator": "fonttools+brotli UI-first", "shards": entries}, separators=(",", ":"))
            + "\n"
        )
    verify(entries)
    print(f"{len(entries)} shards, {sum(e['bytes'] for e in entries):,} total bytes, CSS {CSS.stat().st_size:,} bytes")
