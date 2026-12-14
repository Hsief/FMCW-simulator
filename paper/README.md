# Current manuscript

The current manuscript is [V20](v20/README.md), synchronized with `main` and release `v1.0.0`. The files below describe the archived RC2 experiments and remain available for reproducing those results.

# FMCW-Sim · Original Software Publication

[English article](manuscript.tex) · [中文对照稿](manuscript.zh-CN.md) · [Downloadable release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0-rc.2) · [Evidence](../docs/paper/CLAIM_EVIDENCE_MATRIX.md) · [Experiments](../benchmarks/README.md) · [Submission checklist](submission/CHECKLIST.md)

## Rebuild from source

Use Python 3.11, NumPy 1.26.4, SciPy 1.13.1, Matplotlib 3.9.2, TeX Live with elsarticle, lmodern, amsmath, hyperref and booktabs, BibTeX and Pandoc. From the project root run the following commands.

~~~sh
python -B benchmarks/run.py --suite all --out ../paper-checks
python -B paper/figures.py
cd paper
pdflatex -no-shell-escape -halt-on-error manuscript.tex
bibtex manuscript
pdflatex -no-shell-escape -halt-on-error manuscript.tex
pdflatex -no-shell-escape -halt-on-error manuscript.tex
pandoc manuscript.zh-CN.md -o FMCW-Sim-CN.docx
~~~

The TeX archive already includes the six figure PDFs. For plots use the reproduction archive or a checkout. The workflow reruns the public experiments in an isolated extraction, compares regenerated PDFs and tests for missing references, figures and overflowing boxes. The comparison uses one pinned environment. TeX and font versions affect cross-system layout.

## Artwork and data

| Figure | Output stem | Input |
|---|---|---|
| 1 | architecture | Interface and information flow from the documented code |
| 2 | workbench | [Six original captures](../docs/paper/plates/manifest.json) |
| 3 | optical | [Ray fixture](../docs/reliability/rays.csv) and [complex waveforms](../validation/chirps.py) |
| 4 | residuals | [Measured-ray summary](../docs/p0/) and matched controls |
| 5 | long | [Local information](../docs/paper/geometry/README.md) and [paired scores](../docs/paper/long/README.md) |
| 6 | performance | [Hardware trials](../docs/paper/performance/README.md) |

Each stem has PDF and 400 dpi PNG output. Six additional route plates and lap.pdf show 3D, plan, elevation, errors over time and distance and RPE. Display paths are decimated. Summary scores use every eligible pose. Original images retain native pixel resolution. Source attribution for the adapted mountain plan is in [NOTICE](../public/assets/hills/NOTICE.txt).

The [submission folder](submission/) includes the letter, availability text, author declarations and reviewer questions. Confirm the [publisher requirements](../docs/paper/GUIDE.md) before submission. This branch does not submit to a journal.
