#!/usr/bin/env bash
set -euo pipefail
PAPER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PAPER_DIR"
mkdir -p .build dist

# A normal TeX Live installation (including the release CI) uses these engines.
if kpsewhich amsmath.sty >/dev/null 2>&1; then
  for PAPER_LANG in EN CN; do
    PAPER_ENGINE=pdflatex
    if [[ "$PAPER_LANG" == CN ]]; then PAPER_ENGINE=xelatex; fi
    for PAPER_PASS in 1 2 3; do
      "$PAPER_ENGINE" -no-shell-escape -halt-on-error -interaction=nonstopmode \
        -output-directory=.build -jobname="FMCW-Sim-SoftwareX-v20-$PAPER_LANG" \
        "FMCW-Sim-$PAPER_LANG.tex" > ".build/$PAPER_LANG-$PAPER_PASS.stdout"
    done
  done
else
  # Some managed runtimes contain TeX files but no ls-R databases or formats.
  # This fallback creates its formats and maps under .build, never system-wide.
  python3 scripts/local_texlive.py
fi

python3 scripts/package_outputs.py
