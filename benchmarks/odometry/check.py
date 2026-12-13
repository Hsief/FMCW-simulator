"""Check public plots and full-rate scores. With --raw, rescore unpacked workflow archives."""
import argparse
import base64
import csv
from io import StringIO
import itertools
import json
from pathlib import Path
import zlib

import numpy as np

PUBLIC=Path(__file__).resolve().parents[2]/'docs/paper/long'
METRICS=('poses','coverage','path_m','ate_rmse_m','horizontal_m','vertical_m','velocity_rmse_mps',
         'endpoint_error_m','endpoint_error_deg','endpoint_m_per_km','rpe_rmse_m','rpe_rmse_deg',
         'rpe10_m','rpe10_deg','severe_drift','wall_s','estimate_sha256')
ARMS={'false':'LIO-off','true':'LIO-on','kiss':'KISS-ICP'}


def require(ok,label):
    if not ok:
        raise ValueError(label)


def decode(x):
    return np.frombuffer(zlib.decompress(base64.b64decode(x,validate=True)),dtype='<f4').reshape(-1,9)


def inspect(folder=PUBLIC,raw=None):
    records=[]
    for scene,trial in itertools.product(('street','tunnel','alpine'),('ideal','17')):
        case=f'{scene}-{trial}'
        data=json.loads((folder/(case+'.json')).read_text('utf8'))
        r=data['report']
        require((r['scene'],r['seed'])==(scene,trial),case)
        require(r['protocol']=='7cf69e4c811652cb5423e505d9df6a8c57b66939','protocol')
        require(r['input']['hashes']['route.csv']==r['input']['hashes']['native/trajectory.csv'],'track')
        endpoints={}
        for arm,method in ARMS.items():
            a=r['arms'][arm]
            records.append(dict(scene=scene,seed=trial,method=method,paired=r['paired'],job=data['job'],
                                success=a['success'],failure=a.get('failure',''),**{m:a.get(m) for m in METRICS}))
            if not a['success']:
                require(a.get('failure'),case)
                continue
            n=r['frames'] if arm=='kiss' else a['sent']
            require(abs(a['coverage']-a['poses']/n)<1e-12 and a['poses']>100,case+' coverage')
            require(a['rpe10_pairs']==a['poses']-100 and a['rpe_pairs']==a['poses']-10,case+' pairs')
            require(np.isclose(np.hypot(a['horizontal_m'],a['vertical_m']),a['ate_rmse_m'],rtol=1e-10),'ATE')
            require(np.isclose(a['endpoint_error_m']*1000/a['path_m'],a['endpoint_m_per_km']),'endpoint')
            require(a['severe_drift']==(a['endpoint_m_per_km']>100),'drift')
            lines=decode(data['series'][arm])
            require(np.isfinite(lines).all() and (np.diff(lines[:,0])>0).all(),'time')
            require(np.allclose(lines[[0,-1],0],a['timestamps'],atol=1e-5),'start/end')
            require(np.isclose(lines[-1,1],a['path_m']) and np.isclose(lines[-1,-1],a['endpoint_error_m']),'plot')
            require(np.allclose(np.linalg.norm(lines[:,2:5]-lines[:,5:8],axis=1),lines[:,-1],
                                atol=.0005,rtol=1e-6),'plot error')
            endpoints[arm]=lines[:,:5]
            if raw:
                from run import score
                src=raw/('l1k-'+case)
                file=src/('blind/kiss.tum' if arm=='kiss' else 'runs/one/'+arm+'/results/estimated.tum')
                m,t,plot=score(src/'route.csv',file,n,arm=='kiss')
                for k in METRICS:
                    if k=='wall_s':
                        continue
                    if isinstance(m[k],float):
                        require(np.isclose(m[k],a[k],rtol=1e-9,atol=1e-9),case+arm+k)
                    else:
                        require(m[k]==a[k],case+arm+k)
                require(np.allclose(plot,lines,rtol=1e-6,atol=.0005),case+' archived plot')
        if r['paired']:
            on,off=r['arms']['true'],r['arms']['false']
            require(on['wire']==off['wire'] and on['timestamps']==off['timestamps']
                    and on['poses']==off['poses'] and np.array_equal(endpoints['false'],endpoints['true']),
                    case+' assignment')
    return records


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--raw',type=Path,help='parent of six l1k-<route>-<trial> extracted directories')
    p.add_argument('--write',action='store_true',help='rebuild public summary from job exports')
    args=p.parse_args()
    rows=inspect(raw=args.raw)
    output=StringIO()
    w=csv.DictWriter(output,fieldnames=rows[0],lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    path=PUBLIC/'scores.csv'
    if args.write:
        path.write_bytes(output.getvalue().encode('utf8'))
    require(path.read_text('utf8')==output.getvalue(),'public scores differ')
    for arm in ARMS.values():
        chosen=[r for r in rows if r['method']==arm]
        print(arm,'assigned',len(chosen),'incomplete',sum(not r['success'] for r in chosen),
              'severe',sum(bool(r['severe_drift']) for r in chosen))
    require(any(r['paired'] and r['path_m']>=1000 and r['method']=='LIO-on' for r in rows),'missing kilometre pair')
    print('full-rate scoring repeated' if args.raw else 'aggregate and plotting checks passed')


if __name__=='__main__':
    main()
