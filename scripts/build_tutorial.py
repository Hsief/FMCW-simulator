"""Build the self-contained, offline-capable HTML guide from maintained chapters.

Only regeneration needs Python-Markdown 3.7: python -m pip install Markdown==3.7
The committed HTML, CSS, JS and JPEGs need no build dependency at read time.
"""
from pathlib import Path
import hashlib
import html
import json
import re

import markdown

ROOT = Path(__file__).resolve().parents[1]
BASE_OUT = ROOT / "public/tutorial"
RELEASE = (ROOT / "RELEASE_VERSION").read_text(encoding="utf-8").strip()


def build(language="zh-CN"):
    english = language == "en"
    source = ROOT / ("docs/tutorial/chapters-en" if english else "docs/tutorial/chapters")
    output = BASE_OUT / "en" if english else BASE_OUT
    specs = json.loads((ROOT / ("docs/tutorial/chapters-en.json" if english else "docs/tutorial/chapters.json")).read_text(encoding="utf-8"))
    sections, navigation, record = [], [], []
    for spec in specs:
        raw = (source / spec["file"]).read_text(encoding="utf-8")
        if "GENERATED_" in raw or "TODO_TUTORIAL" in raw:
            raise ValueError(f"Unfinished tutorial chapter: {spec['file']}")
        raw = re.sub(r"^# .+\n", "", raw, count=1)
        body = markdown.markdown(raw, extensions=["tables", "fenced_code", "sane_lists"], output_format="html")
        body = body.replace('href="../../../public/tutorial/', 'href="')
        prose = re.sub(r"<(?:pre|code)\b[^>]*>.*?</(?:pre|code)>", "", body, flags=re.S)
        if "$$" in prose or re.search(r"\\[\[(]|\\(?:frac|mathbf|left|right)\b", prose):
            raise ValueError(f"Raw LaTeX visible in {spec['file']}; use native MathML.")
        if english:
            body = body.replace('src="images/', 'src="../images/').replace('href="images/', 'href="../images/').replace('href="manifest.json"', 'href="../manifest.json"').replace('href="LICENSE.txt"', 'href="../LICENSE.txt"')
        counts = {2: 0, 3: 0, 4: 0}
        headings = []
        def heading(match):
            level, text = int(match[1]), match[2]
            counts[level] += 1
            for deeper in range(level + 1, 5):
                counts[deeper] = 0
            anchor = spec["id"] + "-s" + "-".join(str(counts[i]) for i in range(2, level + 1))
            # Old source numbering was local to each contributing chapter.
            clean = re.sub(r"^(?:\d+\.)*\d+[.、]?\s+", "", text)
            if level <= 3:
                headings.append((anchor, re.sub(r"<[^>]+>", "", clean), level))
            return f'<h{level} id="{anchor}">{clean}</h{level}>'
        body = re.sub(r"<h([234])>(.*?)</h\1>", heading, body, flags=re.S)
        title = html.escape(spec["title"])
        number = spec["number"]
        kicker = (f"User manual · FMCW-Sim {RELEASE}" if number == "00" else f"Chapter {int(number)} · FMCW-Sim {RELEASE}") if english else (f"使用手册 · FMCW-Sim {RELEASE}" if number == "00" else f"第 {int(number)} 章 · FMCW-Sim {RELEASE}")
        toc = "".join(f'<a href="#{anchor}">{html.escape(label)}</a>' for anchor, label, level in headings)
        intro = f'<p class="lead">{html.escape(spec["lead"])}</p>'
        sections.append(f'<article class="chapter" id="{spec["id"]}" data-title="{title}" aria-labelledby="{spec["id"]}-title"><p class="chapter-kicker">{kicker}</p><h1 id="{spec["id"]}-title">{title}</h1>{intro}<nav class="chapter-toc" aria-label="本章目录">{toc}</nav>{body}</article>')
        subnav = "".join(f'<li class="depth-{level}"><a href="#{anchor}">{html.escape(label)}</a></li>' for anchor, label, level in headings)
        navigation.append(f'<li><a class="chapter-link" href="#{spec["id"]}"><span class="number">{number}</span><span>{title}</span></a><ul class="subnav">{subnav}</ul></li>')
        record.append({"id": spec["id"], "title": spec["title"], "source": spec["file"], "sections": len(headings), "tables": body.count("<table>"), "codeBlocks": body.count("<pre>"), "sourceSha256": hashlib.sha256(raw.encode()).hexdigest()})

    page = '''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="FMCW-Sim 完整图文教程：安装、驾驶、科研模式、传感器参数、数据集、开源建图算法和实验评估。"><meta name="color-scheme" content="light"><title>FMCW-Sim 完整教程</title><link rel="stylesheet" href="styles.css"><script src="app.js" defer></script></head>
<body><a class="skip-link" href="#guide-content">跳到正文</a>
<header class="topbar"><button class="button menu-button" id="menu-toggle" type="button" aria-label="打开章节目录" aria-controls="chapter-sidebar" aria-expanded="false">目录</button><a class="brand" href="#ch-overview"><span class="brand-mark">4D</span><span>FMCW-Sim<small>使用手册</small></span></a><div class="search"><label for="guide-search" class="visually-hidden">搜索功能、参数、命令或按键</label><input id="guide-search" type="search" placeholder="搜索功能、参数、命令或按键…" autocomplete="off" aria-controls="search-results"><kbd>/</kbd></div><div class="top-links"><a href="https://hsief.github.io/FMCW-simulator/" target="_blank" rel="noopener">打开模拟器 ↗</a><a class="github-link" href="https://github.com/Hsief/FMCW-simulator" target="_blank" rel="noopener">GitHub</a><button type="button" class="button print-button" id="print-guide">打印手册</button></div></header>
<button class="mobile-shade" type="button" aria-label="收起章节目录"></button><aside class="sidebar" id="chapter-sidebar"><p class="sidebar-label">完整教程 / USER GUIDE</p><nav aria-label="章节目录"><ol class="chapter-nav">__NAV__</ol></nav><div class="sidebar-footer">适用版本 <strong>__VERSION__</strong><br>2026-12-14 · 已对照实际代码<br>图片来自真实应用操作<br><a href="https://github.com/Hsief/FMCW-simulator/releases/tag/__VERSION__">下载软件与离线教程 ↗</a></div></aside>
<main class="layout" id="guide-content" tabindex="-1"><div class="reader"><noscript><p class="noscript">JavaScript 已关闭：下方显示全部章节。浏览器的查找与打印仍可使用；启用 JavaScript 可使用章节菜单、全文搜索与图片放大。</p></noscript><section class="search-results" id="search-results" hidden aria-label="搜索结果"><h1>搜索手册</h1><p id="search-summary" role="status" aria-live="polite"></p><button class="button" id="clear-search" type="button">返回当前章节</button><ol class="result-list" id="result-list"></ol></section>__SECTIONS__<nav class="pager" id="pager" aria-label="章节翻页"></nav><footer class="page-footer">FMCW-Sim · 让观测、估计与评价各有依据<br><a href="https://github.com/Hsief/FMCW-simulator/blob/main/docs/tutorial/README.md">教程维护与来源</a> · <a href="https://github.com/Hsief/FMCW-simulator/issues">报告问题</a></footer></div></main>
<dialog class="lightbox" id="image-dialog" aria-label="界面截图放大"><button class="close-image" type="button" aria-label="关闭放大图片">关闭 ×</button><img alt=""><p></p></dialog><div class="toast" id="toast" role="status" aria-live="polite"></div></body></html>'''
    page = page.replace('<div class="top-links">', '<div class="top-links"><a id="language-switch" class="language-switch" href="'+('../index.html' if english else 'en/index.html')+'" lang="'+('zh-CN' if english else 'en')+'">'+('中文' if english else 'English')+'</a>')
    page = page.replace('2026-12-14 · 已对照实际代码<br>图片来自真实应用操作<br>', '')
    page = page.replace('FMCW-Sim · 让观测、估计与评价各有依据<br>', '')
    if english:
        shell_labels = {
            'lang="zh-CN"': 'lang="en"',
            'FMCW-Sim 完整图文教程：安装、驾驶、科研模式、传感器参数、数据集、开源建图算法和实验评估。':'FMCW-Sim user manual: installation, driving, research workflows, sensor parameters, datasets, upstream mapping algorithms and evaluation.',
            'FMCW-Sim 完整教程':'FMCW-Sim User Manual',
            '跳到正文':'Skip to content', '打开章节目录':'Open chapter navigation',
            '>目录<':'>Contents<', '>使用手册<':'>User Manual<',
            '搜索功能、参数、命令或按键…':'Search functions, parameters, commands or controls…',
            '搜索功能、参数、命令或按键':'Search functions, parameters, commands or controls',
            '打开模拟器 ↗':'Open simulator ↗', '打印手册':'Print manual',
            '收起章节目录':'Close chapter navigation','完整教程 / USER GUIDE':'USER MANUAL / CONTENTS','章节目录':'Chapter navigation',
            '适用版本':'Version', '下载软件与离线教程 ↗':'Software and offline manual ↗',
            'JavaScript 已关闭：下方显示全部章节。浏览器的查找与打印仍可使用；启用 JavaScript 可使用章节菜单、全文搜索与图片放大。':'JavaScript is disabled. All chapters remain readable with browser search and print. Enable JavaScript for chapter navigation, full-text search and image enlargement.',
            '搜索结果':'Search results','搜索手册':'Search the manual','返回当前章节':'Return to current chapter',
            '章节翻页':'Chapter navigation','教程维护与来源':'Manual sources and maintenance','报告问题':'Report an issue',
            '界面截图放大':'Enlarged interface screenshot','关闭放大图片':'Close enlarged image','关闭 ×':'Close ×',
        }
        for original, translation in shell_labels.items():
            page = page.replace(original, translation)
        page = page.replace('id="language-switch" class="language-switch" href="../index.html" lang="en"', 'id="language-switch" class="language-switch" href="../index.html" lang="zh-CN"')
        page = page.replace('href="styles.css"','href="../styles.css"').replace('src="app.js"','src="../app.js"')
        page = page.replace('https://hsief.github.io/FMCW-simulator/" target', 'https://hsief.github.io/FMCW-simulator/?lang=en" target')
    page = page.replace("__VERSION__", RELEASE)
    page = page.replace("__NAV__", "".join(navigation)).replace("__SECTIONS__", "\n".join(sections))
    if english:
        page = page.replace('aria-label="本章目录"', 'aria-label="In this chapter"')
    output.mkdir(parents=True, exist_ok=True)
    (output / "index.html").write_text(page, encoding="utf-8")
    stats = {"schema": "fmcwsim-tutorial-v1", "version": RELEASE, "language": language, "chapters": record, "tables": sum(x["tables"] for x in record), "codeBlocks": sum(x["codeBlocks"] for x in record), "screenshots": []}
    for path in sorted((BASE_OUT / "images").glob("*.jpg")):
        stats["screenshots"].append({"file": "images/"+path.name, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    (output / "manifest.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(json.dumps({"language":language, "chapters":len(record), "tables":stats["tables"], "codeBlocks":stats["codeBlocks"], "screenshots":len(stats["screenshots"]), "htmlBytes":len(page.encode())}))


if __name__ == "__main__":
    build()
    if (ROOT / "docs/tutorial/chapters-en.json").exists():
        build("en")
