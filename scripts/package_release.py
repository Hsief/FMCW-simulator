"""Package binaries built at this revision with the web app and offline adapters."""
import argparse
import hashlib
import importlib.util
import json
import re
from pathlib import Path
import shutil
import struct
import subprocess
import tarfile
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ('main_smoke', 'fmcw_dataset', 'fmcw_parity', 'fmcw_optics',
         'fmcw_site_parity', 'fmcw_imu_parity')


def package(args):
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    tag = (ROOT / "RELEASE_VERSION").read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError(f"Invalid release version: {tag}")
    suffix = '.exe' if args.platform == 'windows-x64' else ''
    if not (args.site / 'index.html').is_file():
        raise ValueError('Missing compiled web application')
    if 'src="./assets/' not in (args.site / 'index.html').read_text():
        raise ValueError('Portable build must use relative Vite base')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        stage = Path(temp) / 'FMCW-Sim'
        (stage / 'bin').mkdir(parents=True)
        for name in TOOLS:
            source = args.build / (name + suffix)
            data = source.read_bytes()
            if suffix:
                offset = struct.unpack_from('<I', data, 60)[0]
                if data[:2] != b'MZ' or data[offset:offset+6] != b'PE\0\0\x64\x86':
                    raise ValueError(f'Expected Windows x64 executable: {name}')
            elif data[:6] != b'\x7fELF\x02\x01' or struct.unpack_from('<H', data, 18)[0] != 62:
                raise ValueError(f'Expected Linux x86_64 ELF: {name}')
            shutil.copy2(source, stage / 'bin' / source.name)
        # Only tracked sources are distributed, excluding local caches and outputs.
        tracked = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
        prefixes = ('integrations/', 'bridge/', 'research/', 'validation/', 'cpp_core/cli/')
        for name in tracked:
            keep = name.startswith(prefixes) or (
                name.startswith('docs/') and Path(name).suffix in {'.md', '.csv', '.json', '.yaml', '.jpg', '.png', '.svg', '.py', '.ts', '.txt', '.ply', '.gz'})
            keep = keep or name in {'LICENSE', 'README.md', 'README.zh-CN.md',
                                   'CITATION.cff', 'CHANGELOG.md',
                                   'scripts/build_lio.sh', 'scripts/replay_lio.sh'}
            if keep and (ROOT / name).is_file():
                target = stage / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(ROOT / name, target)
        shutil.copytree(args.site, stage / 'site')
        notice = stage / 'third_party' / 'eigen'
        notice.mkdir(parents=True)
        for source in args.eigen.glob('COPYING.*'):
            shutil.copy2(source, notice / source.name)
        if not list(notice.iterdir()):
            raise ValueError('Missing Eigen notices')
        spec = importlib.util.spec_from_file_location('preview', ROOT / 'scripts/package_preview.py')
        preview = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(preview)
        (stage / 'start.py').write_text(preview.START, encoding='utf-8')
        (stage / 'start.cmd').write_text(preview.WINDOWS, encoding='utf-8')
        (stage / 'README-RELEASE.txt').write_text(f'''FMCW-Sim {tag}\n\n
Unpack the complete archive. Python 3.11+ is needed for the local web launcher.
Windows: start.cmd. Linux/WSL: python3 start.py. The web address is printed.
Windows native tools require the Microsoft Visual C++ x64 runtime.
Linux native tools target Ubuntu 22.04+ x86_64 with libgomp1/libstdc++6.

Native measurement generator:
  bin/fmcw_dataset --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample
Use bin/fmcw_dataset.exe on Windows. Output directories must not already exist.

The browser includes seven project reference solvers. External FMCW-LIO,
Doppler-ICP and Dynamic-ICP use their genuine upstream implementations.
See integrations/README.md for pinned installation and replay commands.
External dependencies are optional and are not embedded in the browser.
FMCW-LIO requires its ROS 1 Linux/Docker environment; it is an offline replay.
The other two adapters save estimated TUM trajectories and accumulated PLY maps.
These maps do not imply loop closure or globally consistent SLAM.

Source: https://github.com/Hsief/FMCW-simulator/tree/main
Release: https://github.com/Hsief/FMCW-simulator/releases/tag/{tag}
Project code is MIT; third-party code and scene assets retain their own terms.
''', encoding='utf-8')
        (stage / 'build.json').write_text(json.dumps(dict(
            version=tag.removeprefix('v'), revision=revision, platform=args.platform,
            build_type='Release', web_base='./', upstream_dependencies_bundled=False), indent=2)+'\n')
        (stage / 'REVISION.txt').write_text(revision+'\n')
        files = sorted(p for p in stage.rglob('*') if p.is_file())
        (stage / 'SHA256SUMS.txt').write_text(''.join(
            f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(stage).as_posix()}\n'
            for p in files))
        if args.output.suffix == '.zip':
            with zipfile.ZipFile(args.output, 'x', zipfile.ZIP_DEFLATED) as archive:
                for p in sorted(stage.rglob('*')):
                    if p.is_file():
                        archive.write(p, p.relative_to(stage.parent))
            with zipfile.ZipFile(args.output) as archive:
                if archive.testzip():
                    raise ValueError('ZIP integrity check failed')
        else:
            with tarfile.open(args.output, 'x:gz') as archive:
                archive.add(stage, arcname='FMCW-Sim')
    print(json.dumps(dict(file=str(args.output), bytes=args.output.stat().st_size,
                         sha256=hashlib.sha256(args.output.read_bytes()).hexdigest(), revision=revision)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--platform', choices=['windows-x64', 'ubuntu22-x86_64'], required=True)
    parser.add_argument('--build', type=Path, required=True)
    parser.add_argument('--site', type=Path, default=ROOT / 'dist')
    parser.add_argument('--eigen', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    package(parser.parse_args())
