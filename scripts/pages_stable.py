"""Keep the exact deployed main payload when attaching the /next/ subdirectory.

Inventory from deployment 48753522759. Static assets are verified against
the pinned checkout. Any change to main calls for a fresh inventory.
"""
import concurrent.futures
import hashlib
from pathlib import Path
import subprocess
import sys

ROOT = 'https://hsief.github.io/FMCW-simulator/'
PIN = '0ad94f58c4c1cb66a24b14cb090a234593647ce2'
BUNDLES = ['assets/index-B0g4y2aD.js', 'assets/index-CrmjtXQk.css',
           'assets/batchExperiment.worker-DtIGweEp.js', 'assets/computeWorker-kdkzT5C4.js']


def fetch(path):
    return subprocess.check_output([
        'curl', '--silent', '--show-error', '--fail', '--max-time', '70',
        '--retry', '3', '--compressed', ROOT + path
    ])


def main():
    checkout, dest = map(Path, sys.argv[1:])
    if subprocess.check_output(['git', '-C', checkout, 'rev-parse', 'HEAD'], text=True).strip() != PIN:
        raise SystemExit('Unexpected stable revision')
    public = checkout / 'public'
    files = [p.relative_to(public).as_posix() for p in public.rglob('*') if p.is_file()]
    if len(files) != 28 or any(not p.startswith('assets/') for p in files):
        raise SystemExit('Unrecognised root inventory')
    dest.mkdir(exist_ok=False, parents=True)

    def copy(name):
        data = fetch(name)
        if name in files and data != (public / name).read_bytes():
            raise ValueError(f'Deployed asset changed: {name}')
        if not data or data.lstrip().lower().startswith(b'<!doctype html') and name not in ['index.html', '404.html']:
            raise ValueError(f'Unexpected response for {name}')
        p = dest / name
        p.parent.mkdir(exist_ok=True, parents=True)
        p.write_bytes(data)
        return hashlib.sha256(data).hexdigest() + '  ' + name

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for digest in pool.map(copy, sorted(files + BUNDLES + ['index.html', '404.html'])):
            print(digest, flush=True)
    html = (dest / 'index.html').read_bytes()
    if html != (dest / '404.html').read_bytes() or html != fetch(''):
        raise SystemExit('Unexpected stable entry or SPA fallback')
    if not all(('/FMCW-simulator/' + p).encode() in html for p in BUNDLES[:2]):
        raise SystemExit('Stable HTML changed')
    if not all(Path(p).name.encode() in (dest / BUNDLES[0]).read_bytes() for p in BUNDLES[2:]):
        raise SystemExit('Stable worker inventory changed')
    print('Verified stable site against pinned inventory', PIN)


if __name__ == '__main__':
    main()
