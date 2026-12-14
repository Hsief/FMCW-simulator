#!/usr/bin/env python3
"""Use existing TeX Live files when only per-install indexes/maps are absent."""
from pathlib import Path
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / '.build'
RUNTIME = BUILD / 'tex-runtime'
RUNTIME.mkdir(parents=True, exist_ok=True)
ENV = os.environ.copy()
ENV['TEXMF'] = '{/usr/share/texlive/texmf-dist,/usr/share/texmf,/etc/texmf}'
ENV['TEXFORMATS'] = str(RUNTIME) + ':'
ENV['TEXMFVAR'] = str(RUNTIME / 'var')
ENV['TEXMFCONFIG'] = str(RUNTIME / 'config')
ENV['TEXMFCACHE'] = str(RUNTIME / 'cache')


def run(args, directory, log):
    result = subprocess.run(args, cwd=directory, env=ENV, capture_output=True, text=True)
    log.write_text(result.stdout + result.stderr)
    if result.returncode:
        raise RuntimeError(f'{args[0]} failed; see {log}\n' + (result.stdout + result.stderr)[-3000:])


for language, engine, fmt in [('EN', 'pdftex', 'pdflatex'), ('CN', 'xetex', 'xelatex')]:
    format_file = RUNTIME / (fmt + '.fmt')
    if not format_file.is_file():
        run([engine, '-ini', '-interaction=nonstopmode', '-halt-on-error', '-jobname='+fmt,
             '-progname='+fmt, '-etex', fmt+'.ini'], RUNTIME, RUNTIME/(fmt+'-init.stdout'))
    job = 'FMCW-Sim-SoftwareX-v20-' + language
    command = [engine, '-fmt='+str(format_file), '-progname='+fmt, '-no-shell-escape',
               '-interaction=nonstopmode', '-halt-on-error', '-jobname='+job,
               '-output-directory='+str(BUILD)]
    if language == 'EN':
        command += [r'\pdfmapfile{+lm.map}\input{FMCW-Sim-EN.tex}']
    else:
        command += ['-no-pdf', 'FMCW-Sim-CN.tex']
    for number in range(1, 4):
        run(command, ROOT, BUILD/f'{language}-{number}.stdout')
    if language == 'CN':
        run(['xdvipdfmx', '-f', 'lm.map', '-o', str(BUILD/(job+'.pdf')), str(BUILD/(job+'.xdv'))],
            ROOT, BUILD/'CN-xdvipdfmx.stdout')
