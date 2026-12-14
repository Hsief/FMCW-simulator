# Illustrated user guide

[Documentation catalog](../CATALOG.md) · [First experiments](../FIRST_EXPERIMENTS.md)

Open the complete [English manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) or [中文手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html). Local entries are `public/tutorial/en/index.html` and `public/tutorial/index.html`. The HTML tutorial itself works with `file://`; the simulator still requires its local HTTP launcher.

The Chinese source is `chapters/*.md` with `chapters.json`; the complete English source is `chapters-en/*.md` with `chapters-en.json`. Both editions preserve chapter IDs for language switching. Use formal manual language. Required conditions and limitations belong in body text or parameter tables, not small-print annotations. Controls and defaults were audited against implementation; machine-readable inventories accompany the chapters. Genuine UI screenshots are in `public/tutorial/images`; `manifest.json` records their SHA-256 and chapter statistics.

Regenerate after editing the Markdown:

```bash
python -m pip install Markdown==3.7
python scripts/build_tutorial.py
```

Display equations use native MathML; generated pages are checked for raw LaTeX outside code blocks. Check the equations with JavaScript disabled and verify print layout when adding new material.

The web build copies `public/tutorial/` without additional dependencies. Release includes `FMCW-Sim-Tutorial.zip` for standalone reading. No external font/CDN, analytics, remote script or API is required.

When changing a control, update its unit, default, UI range, execution constraint and activation condition together. Keep observation, truth and estimate distinct. Source evidence should remain available to audit claims. Screenshots illustrate the interface; benchmark claims require their separate experiment records. Manuscripts are delivered independently and are not tutorial/project assets.

## Manual previews

![Chinese user manual](previews/manual-zh.jpg)

![English user manual](previews/manual-en.jpg)
