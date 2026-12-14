#!/usr/bin/env python3
"""Validate release-paper sources and package PDF, editable DOCX and sources."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json
import re
import shutil
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
DIST.mkdir(exist_ok=True)
STATE = json.loads((ROOT/'manuscript-state.json').read_text())
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
LINK_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


assert digest(ROOT/'figures/Fig5-SixPanel.pdf') == STATE['figure5_pdf_sha256']
assert digest(ROOT/'figures/Fig5-SixPanel.png') == STATE['figure5_png_sha256']
report = {'release': STATE['release'], 'figure5_preserved': True, 'documents': {}}
for language in ['EN', 'CN']:
    stem = 'FMCW-Sim-SoftwareX-v20-' + language
    log = (ROOT/'.build'/(stem+'.log')).read_text(errors='replace')
    errors = re.findall(r'(?:Overfull \\[hv]box[^\n]*|(?:Citation|Reference)[^\n]*undefined|There were undefined references)', log)
    if errors:
        raise RuntimeError('Unresolved typesetting errors: ' + '\n'.join(errors))
    pdf = ROOT/'.build'/(stem+'.pdf')
    readable = subprocess.check_output(['pdftotext', str(pdf), '-'], text=True)
    if 'v1.0.0-rc.2' in readable or 'v1.0.0' not in readable:
        raise RuntimeError('Stale or missing release version in PDF')
    source = ROOT/'word'/(stem+'.docx')
    with ZipFile(source) as docx:
        document = ET.fromstring(docx.read('word/document.xml'))
        relationships = ET.fromstring(docx.read('word/_rels/document.xml.rels'))
        by_id = {element.get('Id'): element for element in relationships}
        for link in document.iter(W+'hyperlink'):
            rid = link.get(R+'id')
            if rid and by_id[rid].get('Type') != LINK_TYPE:
                raise RuntimeError(f'Invalid Word hyperlink relationship: {language}/{rid}')
        assert hashlib.sha256(docx.read('word/media/image3.png')).hexdigest() == STATE['figure5_png_sha256']
        text = ''.join(node.text or '' for node in document.iter(W+'t'))
        assert 'v1.0.0-rc.2' not in text and 'v1.0.0' in text
    shutil.copy2(pdf, DIST/pdf.name)
    shutil.copy2(source, DIST/source.name)
    report['documents'][language] = {'pdf_sha256': digest(pdf), 'docx_sha256': digest(source),
                                    'figure5_preserved_in_docx': True, 'word_hyperlinks_valid': True}

with ZipFile(DIST/'FMCW-Sim-SoftwareX-v20-Word.zip', 'w', ZIP_DEFLATED, compresslevel=6) as archive:
    for path in sorted((ROOT/'word').glob('*.docx')): archive.write(path, path.name)
with ZipFile(DIST/'FMCW-Sim-SoftwareX-v20-Source.zip', 'w', ZIP_DEFLATED, compresslevel=6) as archive:
    for path in sorted(ROOT.rglob('*')):
        if not path.is_file(): continue
        relative = path.relative_to(ROOT)
        if relative.parts[0] in {'.build', 'dist'} or '__pycache__' in relative.parts: continue
        archive.write(path, Path('FMCW-Sim-SoftwareX-v20')/relative)
(DIST/'paper-build-audit.json').write_text(json.dumps(report, indent=2)+'\n')
hashes = [f'{digest(path)}  {path.name}' for path in sorted(DIST.iterdir()) if path.is_file() and path.name != 'SHA256SUMS']
(DIST/'SHA256SUMS').write_text('\n'.join(hashes)+'\n')
print(json.dumps({'outputs': [str(path) for path in sorted(DIST.iterdir()) if path.is_file()]}, indent=2))
