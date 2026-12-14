"""Offline suite runner. Each invocation creates a new, versioned results directory."""
import argparse
from datetime import datetime, timezone
import hashlib
from importlib import metadata
import json
import os
from pathlib import Path
import platform
import subprocess
import sys
import time
import traceback

ROOT=Path(__file__).resolve().parents[1]
SUITES=('physics','optics','geometry','real_data','odometry','performance','web')


def digest(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()


def git(*args):
    try:
        return subprocess.check_output(['git',*args],cwd=ROOT,text=True,stderr=subprocess.DEVNULL).strip()
    except (OSError,subprocess.CalledProcessError):
        return None


def metadata_record(args):
    files = []
    for folder in ('benchmarks','validation','docs/reliability','docs/p0','docs/paper','docs/official'):
        files.extend((ROOT/folder).rglob('*'))
    files.extend([ROOT/'docs/hill_benchmark.csv',ROOT/'benchmarks/figures.py',ROOT/'cpp_core/cli/imu_start.csv'])
    inputs={p.relative_to(ROOT).as_posix():digest(p) for p in sorted(files)
            if p.is_file() and p.suffix in {'.csv','.py','.json','.cpp','.hpp','.cjs','.jpg'}}
    versions={}
    for name in ['numpy','scipy','matplotlib','kiss-icp']:
        try:
            versions[name]=metadata.version(name)
        except metadata.PackageNotFoundError:
            versions[name]=None
    return dict(schema='fmcwsim-benchmark-v1',started=datetime.now(timezone.utc).isoformat(),
                python=sys.version,dependencies=versions,platform=platform.platform(),
                machine=platform.machine(),cpu=platform.processor(),threads=os.cpu_count(),
                revision=git('rev-parse','HEAD'),modified=git('status','--short','--untracked-files=no'),
                executable_sha256=digest(args.native) if args.native else None,
                suite=args.suite,inputs=inputs,steps=[])


def commands(suite,args,out):
    if suite=='physics':
        yield ['docs/reliability/hand_check.py']
        if args.native:
            yield ['validation/check_native.py',args.native,out/'native.json']
    if suite=='optics':
        yield ['-m','unittest','validation.test_chirps','benchmarks.optics.test_grid','-v']
        yield ['benchmarks/optics/run.py','--out',out/'optics']
    if suite=='geometry':
        yield ['benchmarks/geometry/test_geometry.py','-v']
        if args.native:
            yield ['benchmarks/geometry/run.py','--native',args.native,'--out',out/'geometry']
    if suite=='real_data':
        yield ['docs/examples/check_p0.py']
        yield ['docs/p0/check.py','--rerun','docs/p0']
        yield ['benchmarks/real_data/check.py']
        yield ['-m','unittest','discover','-s','benchmarks/real_data','-v']
    if suite=='performance':
        yield ['benchmarks/performance/check.py']
    if suite=='odometry':
        yield ['benchmarks/odometry/test_score.py','-v']
        yield ['benchmarks/odometry/check.py']
    if suite=='web':
        yield ['benchmarks/web/summarize.py','docs/paper/web']


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--suite',choices=(*SUITES,'all'),required=True)
    p.add_argument('--native',type=Path,help='Run the extended physics and visibility replays with this CLI')
    p.add_argument('--out',type=Path,help='New folder (default: sibling of repository)')
    args=p.parse_args()
    if args.native:
        args.native=Path(os.path.abspath(args.native))
    out=(args.out or ROOT.parent/('bench-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))).resolve()
    meta=metadata_record(args)
    out.mkdir(parents=True,exist_ok=False)
    print('Results',out,flush=True)
    def save():
        (out/'run.json').write_text(json.dumps(meta,indent=2,allow_nan=False)+'\n',encoding='utf8')
    meta['state']='running'
    save()
    for group in (SUITES if args.suite=='all' else (args.suite,)):
        for command in commands(group,args,out):
            cmd=[sys.executable,'-B',*map(str,command)]
            item=dict(suite=group,command=cmd,log=f'{len(meta["steps"]):02d}-{group}.txt')
            meta['steps'].append(item)
            start=time.perf_counter()
            try:
                with (out/item['log']).open('wb') as log:
                    proc=subprocess.run(cmd,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,
                        env={**os.environ,'PYTHONUTF8':'1','OPENBLAS_NUM_THREADS':'1','MKL_NUM_THREADS':'1'})
                item['exit']=proc.returncode
                if proc.returncode:
                    item['error']=(out/item['log']).read_text('utf8',errors='replace')[-1500:]
                    print(item['error'],flush=True)
            except Exception:
                item.update(error=traceback.format_exc(),exit=-1)
            item['seconds']=time.perf_counter()-start
            print(group,cmd[2:],item['exit'],flush=True)
            save()
    meta['outputs']={p.relative_to(out).as_posix():digest(p) for p in out.rglob('*')
                     if p.is_file() and p!=out/'run.json'}
    meta['state']='failed' if any(i['exit'] for i in meta['steps']) else 'passed'
    save()
    return int(meta['state']!='passed')


if __name__=='__main__':
    raise SystemExit(main())
