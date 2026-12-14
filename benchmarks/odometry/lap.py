"""Additional single pass, fixed independently of the six paired trials.

One continuous, ideal 16 x 96 Alpine Pass lap at 10 Hz with symmetric 4 s
acceleration and braking. Same KISS configuration as the paired routes.
No loop closure or piecewise reinitialization. Sparse scan count bounds disk
usage on hosted runners. Keep this result separate from the paired matrix.
"""
from pathlib import Path
import argparse
import json
import os
import subprocess
import numpy as np
from run import reference, write, read, score, digest, KISS

DURATION = 1160.5
N = 11686


def build():
    t = np.arange(-10,N+10)*.1
    a = np.clip((t-4)/4,0,1)
    b = np.clip((1168.5-t)/4,0,1)
    s = np.where(t<=1164.5, 4*(a**3 - .5*a**4) + np.maximum(t-8,0),
                 DURATION-4*(b**3 - .5*b**4))
    ref = reference(Path('geometry/trajectory.csv'),s)[:,2:9]
    if np.linalg.norm(ref[10,:3]-ref[-11,:3])>1e-6:
        raise ValueError('open reference loop')
    np.savetxt('route.csv',np.c_[t,ref],fmt='%.17g',delimiter=',',header='t,x,y,z,qx,qy,qz,qw',comments='')
    subprocess.run(['build/fmcw_dataset','--out','native','--rate','10','--columns','96',
                    '--frames',str(N),'--threads','1','--trajectory-csv','route.csv',
                    '--site-mesh','geometry/site.ply','--level','0'],check=True)


def evaluate():
    hashes={s:digest(Path(s)) for s in ('native/tof.csv','route.csv','geometry/site.ply','native/config.json')}
    info=read(Path('blind/kiss.json'))
    if hashes['native/tof.csv']!=info['sha']:
        raise ValueError('altered input')
    m,t,lines=score(Path('route.csv'),Path('blind/kiss.tum'),N,True)
    m.update(hashes=hashes, wall_s=info['wall_s'],registration_s=info['registration_s'],
             revision=os.getenv('GITHUB_SHA'),run=os.getenv('GITHUB_RUN_ID'),algorithm=KISS)
    write(Path('lap.json'),m)
    np.savetxt('lap.csv',lines,delimiter=',',header=m['plot_columns'],comments='',fmt='%.9f')
    print('LAP_RESULT',json.dumps(m,separators=(',',':'),allow_nan=False))
    for row in lines[::5]:
        print('LAP_SERIES',','.join('%.5f'%v for v in row))
    if len(lines)%5!=1:
        print('LAP_SERIES',','.join('%.5f'%v for v in lines[-1]))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('mode',choices=['build','evaluate'])
    args=parser.parse_args()
    build() if args.mode=='build' else evaluate()
