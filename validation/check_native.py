"""Exercise the production writer and the separate Python verifier, including negative controls."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from verify import verify
from blind import export

ROOT = Path(__file__).resolve().parents[1]
START = ["--trajectory-csv", "cpp_core/cli/imu_start.csv","--frames","200","--rate","10","--columns","180"]
NOISE = ["--level","1","--seed","17","--range-sigma","0.02","--doppler-sigma","0.1","--dropout","0","--correlation","0"]
CASES = {
    "street-ideal": ["--scene","street",*START],
    "tunnel-noisy": ["--scene","tunnel",*START,*NOISE],
    "dynamic": ["--scene","dynamic","--trajectory","slalom","--frames","50","--columns","43"],
    "grid": ["--scene","dynamic","--pattern","grid","--columns","37","--rate","13","--frames","65",
             "--trajectory","slalom","--sync","-0.012","--level","1","--seed","113","--dropout","0.1",
             "--outliers","0.03","--correlation","-0.35","--imu-offset","0.005",
             "--accel-walk","0.003","--gyro-walk","0.0001","--accel-sigma","0.01","--gyro-sigma","0.001"],
    "risley": ["--pattern","risley","--columns","21","--scene","dynamic","--level","1",
               "--frames","26","--rate","7","--trajectory","slalom","--range-step","0.015",
               "--doppler-step","0.03","--velocity-limit","3.2","--sync","0.004"],
    "custom": ["--rays","research/example_rays.csv","--trajectory-csv","cpp_core/cli/example_poses.csv",
               "--frames","12","--rate","10","--sync","-0.005","--scene","street"]
}


def challenge(folder):
    # Perturb raw CSV records. Do not pass an expected hash to the verifier.
    # Coordinated changes can preserve agreement between the exported streams.
    def change(payload, column, func):
        lines = payload.splitlines(keepends=True)
        values = lines[1].strip().split(b",")
        values[column] = str(func(float(values[column]))).encode("ascii")
        lines[1] = b",".join(values) + b"\n"
        return b"".join(lines)

    def remove(payload):
        lines = payload.splitlines(keepends=True)
        return b"".join(lines[:1]+lines[2:])

    def plus(dt):
        return lambda x:x+dt

    tests = {
        "erase_same_hit_everywhere":{k:remove for k in ("truth","obs","tof")},
        "reverse_both_dopplers":{"truth":lambda b:change(b,9,lambda x:-x),
                                  "obs":lambda b:change(b,8,lambda x:-x)},
        "change_range_in_all_tables":{k:lambda b,col=j:change(b,col,plus(.125))
                                      for k,j in (("obs",7),("tof",7),("truth",8))},
        "change_only_world_hit":{"truth":lambda b:change(b,10,plus(.01))},
        "change_object":{"truth":lambda b:change(b,13,plus(1))},
        "change_emission":{"truth":lambda b:change(b,4,plus(.001))},
        "change_only_tof":{"tof":lambda b:change(b,7,plus(.125))},
        "shift_imu_tick":{"imu":lambda b:change(b,0,plus(.005))},
        "reverse_gravity":{"imu":lambda b:change(b,3,lambda x:-x)},
        "change_gyro":{"imu":lambda b:change(b,6,plus(.01))},
        "change_pose":{"poses":lambda b:change(b,2,plus(.01))},
        "change_actor_motion":{"actors":lambda b:change(b,10,plus(1))},
        "truncate":{"obs":lambda b:b.rsplit(b"\n",2)[0]+b"\n"},
        "duplicate_last":{"truth":lambda b:b+b.splitlines(keepends=True)[-1]},
        "nonfinite":{"imu":lambda b:change(b,1,lambda x:float("nan"))},
    }
    rejected = {}
    for tag, mutations in tests.items():
        backup = {}
        try:
            for key,fun in mutations.items():
                file=folder/(key+".csv")
                backup[file]=file.read_bytes()
                bad=fun(backup[file])
                if bad==backup[file]:
                    raise RuntimeError("ineffective mutation "+tag)
                file.write_bytes(bad)
            try:
                verify(folder)
            except ValueError as exc:
                rejected[tag]=str(exc)
            else:
                raise AssertionError(f"accepted corrupted stream: {tag}")
        finally:
            for file, data in backup.items():
                file.write_bytes(data)
    return rejected


def run(native):
    full = dict(cases={}, corruptions_rejected={})
    for label,args in CASES.items():
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as temp:
            dest = Path(temp)/"source"
            subprocess.run([str(native),"--out",str(dest),"--threads","1",*args],cwd=ROOT,check=True)
            report = verify(dest)
            if report["scene"]=="dynamic" and not report["actor_hits"]:
                raise ValueError(f"no actor hits in {label}")
            if label=="dynamic":
                full["corruptions_rejected"]=challenge(dest)
                if verify(dest)!=report:
                    raise ValueError("failed to recover original samples")
            if label=="grid":
                a,b=(export(dest,Path(temp)/mode,mode) for mode in ("fmcw","tof"))
                if a["sha256"]["imu.csv"]!=b["sha256"]["imu.csv"] or a["points"]!=b["points"]:
                    raise ValueError("unpaired blind exports")
            full["cases"][label]=dict(arguments=args,**report)
            print(label,report["rays"],report["hits"],report["observed"],report["actor_hits"],flush=True)
    return full


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("native",type=Path)
    cli.add_argument("out",type=Path)
    args=cli.parse_args()
    result=run(args.native.resolve())
    with args.out.open("x",encoding="utf8",newline="\n") as f:
        f.write(json.dumps(result,indent=2,allow_nan=False)+"\n")
    print("PASS",len(result["cases"]),"cases,",len(result["corruptions_rejected"]),"negative controls")
