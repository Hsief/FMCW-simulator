"""Audit native-v1 datasets from configuration and input knots, never trusting recorded hits."""
import argparse
import sys
from contextlib import ExitStack
import hashlib
import itertools
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation

if __package__:
    from . import oracle_motion as motion, oracle_noise as noise, oracle_scene as scene
else:
    import oracle_motion as motion, oracle_noise as noise, oracle_scene as scene

CLOUD = "frame,ray_id,ring,dt_scan,x,y,z,range"
HEADERS = dict(obs=CLOUD+",doppler", tof=CLOUD,
               truth="frame,ray_id,ring,dt_scan,t_emit,x,y,z,range,doppler,hit_x_W,hit_y_W,hit_z_W,object_id,is_dynamic,vx,vy,vz",
               imu="t,ax,ay,az,gx,gy,gz", poses="frame,t,x,y,z,qx,qy,qz,qw,vx,vy,vz",
               actors="frame,t,object_id,x,y,z,qx,qy,qz,qw,vx,vy,vz,wx,wy,wz",
               trajectory="t,x,y,z,qx,qy,qz,qw",rays="dt_scan,ux,uy,uz,ring")
# Fixed numerical tolerances. None is a claim of accuracy on a real sensor.
TIME, SPACE, TWIST, ATTITUDE = 1e-12, 1e-9, 1e-10, 1e-12


def require(ok, why):
    if not ok:
        raise ValueError(why)


def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda:src.read(1048576), b""):
            h.update(block)
    return h.hexdigest()


def unique(pairs):
    obj = dict(pairs)
    require(len(obj)==len(pairs), "duplicate configuration key")
    return obj


def settings(root):
    cfg = json.loads((root/"config.json").read_text(encoding="utf8"),object_pairs_hook=unique)
    fixed = dict(schema="fmcwsim-native-v1",world="ENU",body="FLU",sensor="FLU",sign=1,
                 p_BL=[0,0,1.65], R_BL=np.eye(3).tolist(), min_range=.05,max_range=300,imu_hz=200)
    for name,expected in fixed.items():
        require(cfg[name]==expected, f"unsupported native calibration or schema: {name}")
    require(cfg["scene"] in ("tunnel","street","dynamic"),"no oracle for this scene")
    require(cfg["trajectory"] in ("straight","slalom","pose_csv"), "unsupported path")
    require(cfg["speed_mps"]==(5 if cfg["trajectory"]=="straight" else None), "trajectory speed")
    require(cfg["pattern"] in ("rotating","grid","risley","custom"), "unsupported pattern")
    for key in ("frames","rays_per_frame","columns","threads","level","seed"):
        require(type(cfg[key]) is int, f"expected integer {key}")
    require(0<cfg["frames"]<=100000 and 1<=cfg["rate"]<=120 and cfg["threads"]>=1
            and cfg["frame_period"]==1/cfg["rate"] and 0<cfg["rays_per_frame"]<=1048576,
            "acquisition dimensions")
    require(abs(cfg["dt_sync"])<=1 and abs(cfg["imu-offset"])<=1, "invalid timing")
    require(cfg["columns"]==(0 if cfg["pattern"]=="custom" else cfg["rays_per_frame"]/16), "wrong columns")
    if cfg["level"]==0:
        for key in ("range-sigma","doppler-sigma","correlation","range-step","doppler-step",
                    "dropout","outliers","velocity-limit","gyro-sigma","gyro-walk","imu-offset",
                    "accel-sigma","accel-walk"):
            require(cfg[key]==0, "nonideal Level 0 field: "+key)
    return cfg


class Reader:
    def __init__(self, root, name, stack):
        self.name = name
        self.count = 0
        self.width = len(HEADERS[name].split(","))
        self.fp = stack.enter_context((root/(name+".csv")).open(encoding="ascii"))
        require(self.fp.readline().rstrip("\r\n")==HEADERS[name], name+" header")

    def take(self, n=None):
        if n==0:
            return np.empty((0,self.width))
        lines = list(itertools.islice(self.fp,n))
        require(lines and (n is None or n==len(lines)),f"{self.name} missing rows after {self.count}")
        values = np.loadtxt(lines, delimiter=",",ndmin=2,comments=None)
        require(values.shape==(len(lines),self.width) and np.isfinite(values).all(),
                f"{self.name} invalid rows after {self.count}")
        self.count += len(lines)
        return values

    def finish(self):
        require(self.fp.readline()=="",f"{self.name} unexpected rows after {self.count}")


def verify(root):
    root = Path(root)
    cfg = settings(root)
    frames, rate, sync = cfg["frames"], cfg["rate"], cfg["dt_sync"]
    names = ["poses","actors","imu","obs","tof","truth"]
    if cfg["pattern"]=="custom":
        names.append("rays")
    if cfg["trajectory"]=="pose_csv":
        names.append("trajectory")
    files = ["config.json"]+[k+".csv" for k in names]
    before = {k:sha(root/k) for k in files}
    maxima = {}
    report = dict(status="pass",scope="native-v1 numerical replay only",sha256=before,
                  scene=cfg["scene"],trajectory=cfg["trajectory"],pattern=cfg["pattern"],
                  frames=frames,level=cfg["level"],rays=frames*cfg["rays_per_frame"],actor_hits=0)
    context = "motion"

    def check(name, actual, expected, tolerance=0):
        require(actual.shape==expected.shape, name+" shape mismatch")
        diff = np.abs(actual-expected)
        bad = ~(diff<=tolerance)
        if bad.any():
            i = tuple(int(v[0]) for v in np.nonzero(bad))
            raise ValueError(f"{context}, {name}{i}: {actual[i]} differs from {expected[i]}")
        maxima[name] = max(maxima.get(name,0.), float(diff.max(initial=0.)))

    with ExitStack() as stack:
        rows = {k:Reader(root,k,stack) for k in names}
        custom = None
        if "rays" in rows:
            custom = rows["rays"].take(cfg["rays_per_frame"])
            require(np.all((custom[:,0]>=0)&(custom[:,0]<1/rate)) and
                    np.all(abs(np.sum(custom[:,1:4]**2,axis=1)-1)<=1e-12) and
                    np.all((custom[:,4]>=0)&(custom[:,4]<=2**32-1)&(custom[:,4]%1==0)), "invalid rays")
        track = rows["trajectory"].take() if "trajectory" in rows else None
        if track is not None:
            require(track[0,0]<=min(0.,sync) and track[-1,0]>=frames/rate+max(0.,sync),
                    "insufficient pose support")
        at = motion.make_motion(cfg["trajectory"],track)
        index = np.arange(frames)
        t0 = index*(1/rate)
        p,r,v,_,_ = at(t0)
        pose = rows["poses"].take(frames)
        check("pose_index",pose[:,0],index)
        check("pose_time_s",pose[:,1],t0,TIME)
        check("body_m",pose[:,2:5],p,SPACE)
        check("quaternion_norm",np.linalg.norm(pose[:,5:9],axis=1),np.ones(frames),ATTITUDE)
        check("rotation_matrix",Rotation.from_quat(pose[:,5:9]).as_matrix(),r,ATTITUDE)
        check("body_mps",pose[:,9:],v,TWIST)
        if cfg["scene"]=="dynamic":
            actor = rows["actors"].take(2*frames)
            ids = np.tile([1000000,1000001],frames)
            time = np.repeat(t0,2)
            check("actor_index",actor[:,0],np.repeat(index,2))
            check("actor_time_s",actor[:,1],time,TIME)
            check("actor_id",actor[:,2],ids)
            speed = np.tile([-4.,5.8],frames)
            check("actor_m",actor[:,3:6],np.column_stack((np.tile([16,11],frames)+time*speed,
                  np.tile([3.5,0.],frames),np.zeros(len(time)))),SPACE)
            check("actor_quaternion",np.abs(actor[:,6:10]),np.tile([[0,0,1,0],[0,0,0,1]],(frames,1)),ATTITUDE)
            check("actor_mps",actor[:,10],speed,TWIST)
            check("actor_other_rates",actor[:,11:],np.zeros_like(actor[:,11:]),TWIST)

        # Use a single epoch grid, independent of floating point scan segmentation.
        def tick(x):
            t = x*200
            return round(t) if abs(t-round(t))<=8*np.finfo(float).eps*max(1,abs(t)) else int(np.ceil(t))
        ts = np.arange(tick(sync),tick(frames/rate+sync))/200.
        imu = rows["imu"].take(len(ts))
        stamp, specific, gyro = noise.imu(cfg,ts,*motion.inertial(at,ts))
        check("imu_time_s",imu[:,0],stamp,TIME)
        check("specific_mps2",imu[:,1:4],specific,TWIST)
        check("gyro_radps",imu[:,4:7],gyro,TWIST)

        batch = max(1,32768//cfg["rays_per_frame"])
        for start in range(0,frames,batch):
            group = index[start:start+batch]
            context = f"frames {start}..{group[-1]}"
            f,ray,ring,dt,u = motion.beams(cfg,group,custom)
            t = f*(1/rate)+dt+sync
            origin,d,vel = motion.optical(at,t,u)
            distance,label,target = scene.first_hit(cfg["scene"],frames,rate,t,origin,d)
            hit = np.isfinite(distance)
            count = np.count_nonzero(hit)
            gt = rows["truth"].take(count)
            keys = np.column_stack((f,ray,ring))[hit]
            check("first_hit_frame_ray_ring",gt[:,:3],keys)
            check("beam_dt_s",gt[:,3],dt[hit],TIME)
            check("emission_s",gt[:,4],t[hit],TIME)
            length = distance[hit]
            speed = np.sum((target[hit]-vel[hit])*d[hit],axis=1)
            check("truth_local_m",gt[:,5:8],u[hit]*length[:,None],SPACE)
            check("first_range_m",gt[:,8],length,SPACE)
            check("radial_mps",gt[:,9],speed,TWIST)
            check("world_hit_m",gt[:,10:13],origin[hit]+length[:,None]*d[hit],SPACE)
            check("object_id",gt[:,13],label[hit])
            dynamic = label[hit]>=1000000
            report["actor_hits"] += int(np.count_nonzero(dynamic))
            check("dynamic",gt[:,14],dynamic.astype(float))
            check("target_mps",gt[:,15:18],target[hit],TWIST)

            keep,rmeas,dmeas = noise.lidar(cfg,f[hit],ray[hit],length,speed)
            n = np.count_nonzero(keep)
            obs,tof = rows["obs"].take(n),rows["tof"].take(n)
            check("shared_tof",obs[:,:8],tof)
            check("observed_frame_ray_ring",obs[:,:3],keys[keep])
            check("fp32_encoding",obs[:,3:],obs[:,3:].astype("f").astype(float))
            check("observed_dt_s",obs[:,3],dt[hit][keep].astype("f").astype(float))
            # Compare to the analytic prediction within the actual rounding cell
            # of the stored float. This does not require the C++ libm and NumPy
            # to round a grazing intersection on the same side of a halfway tie.
            def measured(name, actual, ideal, tol):
                value = actual.astype("f")
                step = np.abs(np.nextafter(value,np.where(ideal>=actual,np.float32(np.inf),
                                      np.float32(-np.inf)).astype("f")).astype(float)-actual)
                check(name,actual,ideal,tol+step*.5)
            measured("observed_xyz_m",obs[:,4:7],u[hit][keep]*rmeas[keep,None],SPACE)
            measured("observed_range_m",obs[:,7],rmeas[keep],SPACE)
            if cfg["velocity-limit"]:
                check("folded_doppler",obs[:,8],noise.encode_velocity(cfg,dmeas[keep]).astype(float),TWIST)
            else:
                measured("observed_doppler_mps",obs[:,8],dmeas[keep],TWIST)

        for reader in rows.values():
            reader.finish()
        report.update(hits=rows["truth"].count, misses=report["rays"]-rows["truth"].count,
                      observed=rows["obs"].count, imu=rows["imu"].count, max_absolute_difference=maxima)
    require(before=={k:sha(root/k) for k in files}, "source changed during validation")
    return report


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset",type=Path)
    parser.add_argument("--out",type=Path)
    parser.add_argument("--match",type=Path,help="also require exact file hashes from a trusted prior report")
    args=parser.parse_args()
    try:
        result=verify(args.dataset)
        if args.match:
            original=json.loads(args.match.read_text(encoding="utf8"),object_pairs_hook=unique)
            require(original["status"]=="pass" and result["sha256"]==original["sha256"],
                    "byte identity with trusted report failed")
            result["exact_hash_match"]=True
    except (ValueError,KeyError,OSError,TypeError,OverflowError) as ex:
        result=dict(status="fail",reason=str(ex))
    encoded=json.dumps(result,indent=2,allow_nan=False)+"\n"
    if args.out:
        with args.out.open("x",encoding="utf8",newline="\n") as file:
            file.write(encoded)
    print(encoded,end="")
    sys.exit(0 if result["status"]=="pass" else 1)
