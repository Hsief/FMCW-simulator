# FMCW-Sim SoftwareX manuscript V20

This directory contains the English and Chinese article sources for release
`v1.0.0`, editable Word editions, figures and a reproducible PDF build.

The code snapshot is pinned to
[v1.0.0](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0).
Development and current documentation use
[main](https://github.com/Hsief/FMCW-simulator/tree/main).
Compiled software is published on the
[v1.0.0 release page](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0).

## Build

On Ubuntu install the following packages:

```sh
sudo apt-get update
sudo apt-get install --no-install-recommends \
  texlive-publishers texlive-latex-extra texlive-fonts-recommended \
  texlive-xetex texlive-science lmodern fonts-noto-cjk fonts-dejavu-core \
  poppler-utils python3
```

From the repository root:

```sh
bash paper/v20/build.sh
```

English is compiled with pdfLaTeX and Chinese with XeLaTeX. Each is run three
times to resolve references. The build uses no shell escape and does not run
new physical simulations or algorithm experiments. A local fallback handles
managed TeX installations whose installed package files lack indexes or format
files; all generated caches stay under `.build/`.

Outputs under `paper/v20/dist/`:

- `FMCW-Sim-SoftwareX-v20-EN.pdf`
- `FMCW-Sim-SoftwareX-v20-CN.pdf`
- `FMCW-Sim-SoftwareX-v20-EN.docx`
- `FMCW-Sim-SoftwareX-v20-CN.docx`
- `FMCW-Sim-SoftwareX-v20-Word.zip` — both editable Word files.
- `FMCW-Sim-SoftwareX-v20-Source.zip` — TeX, figures, Word authoring sources,
  build scripts and provenance; excludes generated build/cache directories.
- `paper-build-audit.json` and `SHA256SUMS`.

The DOCX files in `word/` are synchronized editable authoring sources. The
build validates their hyperlink relationships and protected Figure 5 and
copies them into `dist/`; it does not convert the compiled PDF into Word.
The original PDF image resources in Word were converted to 300 dpi PNG in V18
for Word/LibreOffice compatibility. V20 changes the interface description,
release metadata, valid hyperlinks and Figure 3 while retaining the large-point
V19 Figure 5 byte for byte.

## Algorithm scope and evidence

The article describes Open3D 0.19 DICP and the authors' Dynamic-ICP through
NDJSON workers, plus the pinned FMCW-LIO offline ROS replay adapter. Outputs
are estimated TUM trajectories and PLY maps accumulated using estimated poses.
The integration scope is odometry and map accumulation, not a loop-closure
or globally optimized SLAM claim.

Small synthetic replay checks exercised the actual DICP and Dynamic-ICP
implementations and checked isolation of held-out reference fields. These
checks are described as software integration checks; their residuals are not
presented as a scene-level accuracy benchmark. The FMCW-LIO upstream replay
status belongs to the separate integration/release validation record; the
article does not claim a newly completed FMCW-LIO experiment.

Upstream versions, licenses, commands and execution evidence are documented in
[the integration guide](https://github.com/Hsief/FMCW-simulator/blob/main/integrations/README.md).
The simulator's dependencies and the algorithm-specific dependencies are
listed separately in the article's code metadata table.

## Figures and publisher class

`figures/Fig5-SixPanel.pdf` and `.png` are the approved V19 artwork, including
the larger point display, actual moving frame and signed Doppler scale. Their
hashes are checked against `manuscript-state.json` at every build. No new
screenshots or point recolouring are performed by this build.

Figure 3 distinguishes NDJSON workers from ROS replay and routes independent
references only to post-run evaluation. Its source is `scripts/make_figure3.py`.
Regeneration requires Matplotlib and the Liberation Serif / Noto Serif CJK SC
fonts; pre-generated PDF/PNG files are committed so the release build does not
need those Python packages.

The unmodified `elsarticle.cls` is generated from Elsevier's official
`elsarticle` 3.5 source package (2026-01-09), obtained from
<https://ctan.org/pkg/elsarticle>. The corresponding `.dtx`, `.ins`, README and
manifest are in `vendor/elsarticle/`; the class retains its LPPL notice.
