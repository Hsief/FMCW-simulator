"""Diagnostic of the velocity subspace of a held-out residual vector.

Usage: python docs/examples/velocity_projection.py PRIVATE/real PRIVATE/model.npz output.csv
"""
import argparse
import json
from pathlib import Path
import sys
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"research"))
import calibrate as c


def solve(u, e):
    # Fit a common perturbation in local sensor components across the sweep.
    # For a receding-positive convention the signed Jacobian is -u.
    x,_,rank,s = np.linalg.lstsq(-u,e,rcond=1e-12)
    if rank != 3:
        return None
    projection = -u @ x
    np.testing.assert_allclose(u.T@(e-projection),0,rtol=0,atol=1e-8)
    return x, np.sum(projection**2,axis=0), s[0]/s[-1]


def run(folder, model_path, output):
    spec=json.loads(c.DEFAULT.read_text(encoding="utf8"))
    c.validate(spec)
    model, curves = c.load(model_path)
    if c.fingerprint(model["protocol"]) != c.fingerprint(spec):
        raise ValueError("calibration and evaluation protocol mismatch")
    used={m["sha256"] for m in model["training"]}
    rows=[]
    for cohort,ids in spec["evaluation"].items():
        for name in ids:
            data,info=c.read_drive(folder,name,spec)
            if info["sha256"] in used:
                raise ValueError("overlapping drives")
            used.add(info["sha256"])
            with np.load(folder/(name+".npz"),allow_pickle=False) as raw:
                xyz=np.column_stack([raw[k] for k in "xyz"])[raw["valid"] & raw["static"]]
            u=xyz/data["range"][:,None]
            np.testing.assert_allclose(np.linalg.norm(u,axis=1),1,rtol=0,atol=1e-7)
            cells,_,_=c.model_bins(model,data)
            arms=[("real","")]
            err=[data["residual"]]
            for seed in spec["seeds"]:
                samples=c.draw(model,curves,cells,[seed,int(c.fingerprint(name)[:8],16)])
                for key in c.MODELS:
                    arms.append((key,seed))
                    err.append(samples[key])
            boundaries=np.r_[0,np.flatnonzero(np.diff(data["frame"]))+1,len(u)]
            # Diagnostic only. Permuting the observed residuals within each frame
            # preserves its entire distribution and mean, while breaking the
            # association with emission time, direction and signal conditions.
            for seed in spec["seeds"]:
                rng=np.random.default_rng([seed,int(c.fingerprint(name)[:8],16)])
                shuffled=data["residual"].copy()
                for lo,hi in zip(boundaries[:-1],boundaries[1:],strict=True):
                    rng.shuffle(shuffled[lo:hi])
                np.testing.assert_array_equal(np.sort(shuffled),np.sort(data["residual"]))
                np.testing.assert_allclose(np.add.reduceat(shuffled,boundaries[:-1]),
                                           np.add.reduceat(data["residual"],boundaries[:-1]),
                                           atol=1e-10,rtol=0)
                arms.append(("permuted",seed))
                err.append(shuffled)
            e=np.stack(err,axis=1)
            fit,energy,condition,weak_angle=[],[],[],[]
            for start,stop in zip(boundaries[:-1],boundaries[1:],strict=True):
                r=solve(u[start:stop],e[start:stop])
                if r is None:
                    continue
                x,power,k=r
                normal=np.linalg.svd(u[start:stop],full_matrices=False)[2][-1]
                weak_angle.append(np.rad2deg(np.arccos(min(abs(normal[2]),1.))))
                fit.append(x)
                condition.append(k)
                energy.append((power,np.sum(e[start:stop]**2,axis=0)))
            if not fit:
                raise ValueError("no full-rank frames")
            projected,total=np.sum(energy,axis=0)
            rms=np.sqrt(np.mean(np.sum(np.square(fit),axis=1),axis=0))
            axis_rms=np.sqrt(np.mean(np.square(fit),axis=0))
            np.testing.assert_allclose(np.linalg.norm(axis_rms,axis=0),rms,rtol=1e-12,atol=0)
            for i,(key,seed) in enumerate(arms):
                rows.append(dict(group=cohort,sequence=name,variant=key,seed=seed,
                    frames=info["frames"],full_rank=len(fit),empty=info["frames"]-len(boundaries)+1,
                    deficient=len(boundaries)-1-len(fit),condition_p95=np.quantile(condition,.95),
                    projected_energy_fraction=projected[i]/total[i],velocity_rms_mps=rms[i],
                    mean_forward_mps=np.mean(fit,axis=0)[0,i],
                    x_rms_mps=axis_rms[0,i],y_rms_mps=axis_rms[1,i],z_rms_mps=axis_rms[2,i],
                    median_weak_angle_to_z_deg=np.median(weak_angle)))
            print(name,len(fit),{k:round(float(np.mean([rms[i] for i,(v,_) in enumerate(arms) if v==k])),6)
                                  for k in ("real",*c.MODELS,"permuted")})
    c.write_csv(output,rows)


if __name__=="__main__":
    # Exact span and an orthogonal component with known energy.
    u=np.vstack([np.eye(3),np.eye(3)])
    x=np.array([[1.],[2.],[3.]])
    d=-u @ x + np.array([1.,0.,0.,-1.,0.,0.])[:,None]
    fit,energy,_=solve(u,d)
    np.testing.assert_allclose(fit,x,atol=1e-14,rtol=0)
    np.testing.assert_allclose(energy,[28.],atol=1e-13,rtol=0)
    assert solve(np.zeros((7,3)),np.ones((7,1))) is None
    parser=argparse.ArgumentParser(description=__doc__)
    for field in ("cache","model","output"):
        parser.add_argument(field,type=Path)
    args=parser.parse_args()
    run(args.cache,args.model,args.output)
