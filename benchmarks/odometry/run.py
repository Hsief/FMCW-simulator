"""Generate, run the geometry baseline, or score the frozen uninterrupted trials."""
from pathlib import Path
from time import perf_counter
import argparse
import base64
import json
import os
import platform
import subprocess
import sys
import traceback
import zlib
import numpy as np
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'research'))
from score_lio import reference
from kit import digest
from external_odometry import Kiss, estimate, body_trajectory, in_first_body
from evaluate import pose_scores
from fmcw_lio import export

FRAMES = {'alpine': 1850, 'tunnel': 2150, 'street': 1200}
LIO = '5c21d1bef29a63946c2ef556dc0882fb7868c57e'
KISS = 'b16835283aee62f7d5e2bdf6c1c3bb2930de74ff'  # upstream v1.3.0 tag
PROTOCOL = '7cf69e4c811652cb5423e505d9df6a8c57b66939'


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def write(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False)+'\n', encoding='utf8')


def track(scene, output):
    # Smooth speed from zero to cruise, then one second of route time per second.
    t = np.arange(-10, FRAMES[scene]+11)*.1
    a = np.clip((t-4)/4, 0, 1)
    s = 4*(a**3 - .5*a**4) + np.maximum(t-8, 0)
    if scene == 'alpine':
        data = reference(Path('geometry/trajectory.csv'), s)[:, 2:9]
    else:
        x = 5*s
        k = 2*np.pi/92
        y = .8*(1-np.cos(k*x))
        yaw = np.arctan(.8*k*np.sin(k*x))
        # Body heave and tilt, prescribed independently of tyre forces.
        z = .09 + .025*np.sin(x/7)
        roll = .012*np.sin(k*x)
        pitch = -.01*np.sin(x/8)
        q = Rotation.from_euler('xyz', np.c_[roll,pitch,yaw]).as_quat()
        data = np.c_[x,y,z,q]
    if not np.isfinite(data).all():
        raise ValueError('route outside spline support')
    np.savetxt(output, np.c_[t,data], fmt='%.17g', delimiter=',',
               comments='', header='t,x,y,z,qx,qy,qz,qw')


def generate(args):
    track(args.scene, Path('route.csv'))
    source = Path('native')
    cmd = [args.native, '--out', str(source), '--rate', '10', '--columns', '180',
           '--frames', str(FRAMES[args.scene]), '--threads', '2', '--trajectory-csv', 'route.csv']
    if args.scene == 'alpine':
        cmd += ['--site-mesh', 'geometry/site.ply']
    else:
        cmd += ['--scene', args.scene]
    cmd += (['--level','0'] if args.seed == 'ideal' else
            ['--level','1','--seed',args.seed,'--range-sigma','.02','--doppler-sigma','.1',
             '--dropout','0','--correlation','0'])
    start = perf_counter()
    subprocess.run(cmd, check=True)
    generated = perf_counter()-start
    files = [Path('route.csv'),source/'config.json',source/'imu.csv',
             source/'obs.csv',source/'tof.csv',source/'trajectory.csv',source/'poses.csv']
    if args.scene == 'alpine':
        files.extend([Path('geometry/site.ply'),Path('geometry/trajectory.csv')])
    # After hashing, expose only observations to KISS and only the ROS bundle to LIO.
    write(Path('inputs.json'), dict(command=cmd, seconds=generated,
          machine=platform.platform(), cpu=platform.processor(), simulator=digest(Path(args.native)),
          hashes={str(f):digest(f) for f in files}))
    export(source, Path('runs/one/true'), reserve_tail=True)


def kiss():
    start = perf_counter()
    backend = Kiss()
    if backend.info['version'] != '1.3.0':
        raise ValueError('unexpected KISS version')
    lidar, times = estimate(Path('tof.csv'), int(os.environ['FRAMES']), .1, backend, True)
    mount = np.eye(4)
    mount[2,3] = 1.65
    out = body_trajectory(lidar, mount, .1)
    np.savetxt('kiss.tum',out[:,1:9],fmt='%.17g')
    write(Path('kiss.json'), dict(wall_s=perf_counter()-start, registration_s=float(times.sum()),
                                  settings=backend.info, sha=digest(Path('tof.csv'))))


def score(path, est, n, is_kiss=False):
    p = np.loadtxt(est, ndmin=2)
    if p.shape[1]!=8 or len(p)<101 or not np.isfinite(p).all():
        raise ValueError('nonfinite or insufficient poses')
    t = p[:,0]
    if (not np.allclose(np.linalg.norm(p[:,4:],axis=1),1,rtol=0,atol=1e-6)
            or t[0]<0 or t[0]>2.5 or abs(t[-1]-n/10)>.11
            or not np.all((.09<np.diff(t)) & (np.diff(t)<.11))):
        raise ValueError(f'pose or 10 Hz coverage invalid, count={len(p)} span={t[0]},{t[-1]}')
    grid = np.rint(t*10).astype(int)
    if (not np.all(np.diff(grid)==1) or grid[-1]!=n-int(is_kiss)
            or (is_kiss and (len(t)!=n or not np.allclose(t,np.arange(n)*.1,rtol=0,atol=1e-8)))):
        raise ValueError('missing epochs')
    r0 = reference(path,t)
    e = in_first_body(np.c_[np.arange(len(p)),p,np.gradient(p[:,1:4],t,axis=0)])
    r = in_first_body(r0)
    # Rotate both into the original ENU axes for horizontal and height errors.
    rot = Rotation.from_quat(r0[0,5:9])
    delta = rot.apply(e[:,2:5]-r[:,2:5])
    aligned = rot.apply(e[:,2:5])+r0[0,2:5]
    m = pose_scores(r,e,lag=10)
    long = pose_scores(r,e,lag=100)
    distance = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(r[:,2:5],axis=0),axis=1))]
    m.update(alignment='first body pose', horizontal_m=float(np.mean(np.sum(delta[:,:2]**2,axis=1))**.5),
             vertical_m=float(np.mean(delta[:,2]**2)**.5), endpoint_m_per_km=m['endpoint_error_per_path']*1000,
             severe_drift=bool(m['endpoint_error_per_path']>.1), rpe10_m=long['rpe_rmse_m'],
             rpe10_deg=long['rpe_rmse_deg'], rpe10_pairs=long['rpe_pairs'], coverage=len(p)/n,
             timestamps=[float(t[0]),float(t[-1])], estimate_sha256=digest(est),
             plot_columns='t,distance,x,y,z,est_x,est_y,est_z,error')
    ix = np.unique(np.r_[np.arange(0,len(p),10),len(p)-1])
    lines = np.c_[t,distance,r0[:,2:5],aligned,np.linalg.norm(delta,axis=1)][ix]
    return m,t,lines


def evaluate(args):
    base = Path('runs/one')
    n = FRAMES[args.scene]
    cfg = read(Path('native/config.json'))
    expect = dict(scene='site_mesh' if args.scene=='alpine' else args.scene, columns=180, frames=n,
                  rate=10, imu_hz=200, sign=1, p_BL=[0,0,1.65], R_BL=np.eye(3).tolist(), dt_sync=0,
                  level=int(args.seed!='ideal'))
    if args.seed!='ideal':
        expect.update(seed=int(args.seed), dropout=0, correlation=0, **{'range-sigma':.02, 'doppler-sigma':.1})
    if any(cfg[k]!=v for k,v in expect.items()):
        raise ValueError('configuration mismatch')
    trials = {}
    report = dict(scene=args.scene, seed=args.seed, protocol=PROTOCOL, input=read(Path('inputs.json')),
                  sha=os.getenv('GITHUB_SHA'), run=os.getenv('GITHUB_RUN_ID'), frames=n,
                  lio=LIO, kiss_tag=KISS, arms=trials)
    stamps = {}
    for key in ('true','false','kiss'):
        arm = trials[key] = {'success':False}
        try:
            if key=='kiss':
                res = Path('blind')
                info = read(res/'kiss.json')
                if info['sha']!=digest(Path('native/tof.csv')):
                    raise ValueError('changed geometry')
                file = res/'kiss.tum'
                arm.update(wall_s=info['wall_s'],registration_s=info['registration_s'])
                count=n
            else:
                folder=base/key
                res=folder/'results'
                info=read(folder/'manifest.json')
                meta=read(res/'replay.json')
                sha=digest(folder/'messages.bin')
                count=info['sent_frames']
                if (count not in (n-1,n) or sha!=info['messages_sha256'] or sha!=meta['source_sha256']
                        or meta['use_doppler']!=(key=='true') or meta['sent_frames']!=count
                        or meta['init_method']!=2 or info['imu']!=20*n):
                    raise ValueError('invalid bundle')
                file = res/'estimated.tum'
                arm.update(wire=sha, wall_s=float((folder/'elapsed.txt').read_text()),sent=count,
                           points=info['sent_points'])
            m,t,lines = score(Path('native/trajectory.csv'),file,count,key=='kiss')
            if key!='kiss' and len(t)!=meta['poses']:
                raise ValueError('pose count')
            stamps[key]=t
            arm.update(m,success=True)
            np.savetxt(key+'.csv',lines,delimiter=',',header=m['plot_columns'],comments='',fmt='%.9f')
            # Float32 plotting copy only. Scores and archived TUM files retain full precision.
            data=base64.b64encode(zlib.compress(lines.astype('<f4').tobytes())).decode()
            for i in range(0,len(data),700):
                print('L1K_SERIES',key,i,data[i:i+700])
        except Exception as exc:
            traceback.print_exc()
            arm['failure']=str(exc)
    report['paired']=bool(all(trials[k]['success'] for k in ('true','false'))
                          and trials['true']['wire']==trials['false']['wire']
                          and np.array_equal(stamps['true'],stamps['false']))
    write(Path('report.json'),report)
    print('L1K_RESULT',json.dumps(report,separators=(',',':'),allow_nan=False),flush=True)
    if not report['paired'] or not trials['kiss']['success']:
        raise RuntimeError('unpaired or missing results, see report.json')


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('action',choices=['generate','kiss','evaluate'])
    cli.add_argument('--scene',choices=FRAMES,default=os.getenv('SCENE'))
    cli.add_argument('--seed',choices=['ideal','17'],default=os.getenv('TRIAL'))
    cli.add_argument('--native',default='build/fmcw_dataset')
    arg=cli.parse_args()
    if arg.action=='kiss':
        kiss()
    elif not arg.scene or not arg.seed:
        cli.error('scene and seed required')
    elif arg.action=='generate':
        generate(arg)
    else:
        evaluate(arg)
