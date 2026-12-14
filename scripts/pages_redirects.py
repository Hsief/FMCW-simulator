"""Keep former preview links working after the single main deployment."""
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'dist'
redirect = '''<!doctype html><meta charset="utf-8"><title>FMCW-Sim</title>
<p>Opening the unified <a href="../">FMCW-Sim</a> deployment…</p>
<script>location.replace('../' + location.search + location.hash);</script>\n'''
for name in ('next', 'motion-preview'):
    target = root / name
    target.mkdir(exist_ok=True)
    (target / 'index.html').write_text(redirect, encoding='utf-8')
