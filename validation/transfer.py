"""Window-level differential check. Read docs/reliability/PROTOCOL.md before use."""
import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "research"))
import calibrate as cal

NAMES = ["boreas-2024-12-04-" + t for t in ("14-34","14-59","15-04","15-10","15-19","15-24")]
VARIANTS = ("fixed", "conditional")
BASE_HASH = "8b910ef7f68518d7c7c658b17220c46ccfa0cec49f7c4164fad52027a9cb74c3"


def estimate(u, d):
    """The whole interface to the solvers. No reference, prior, labels, metadata or clock."""
    def solve(weight):
        v, _, rank, _ = np.linalg.lstsq(-u * weight[:, None], d * weight, rcond=1e-12)
        if rank != 3 or not np.isfinite(v).all():
            raise ValueError("no finite full-rank velocity estimate")
        return v

    base = v = solve(np.ones(len(u)))
    for _ in range(10):
        r = np.abs(d + u @ v)
        v = solve(np.sqrt(.15 / np.maximum(r, .15)))
    return np.stack((base,v))


def effect(squared, picks):
    # Input is (seeds, frames, methods). Re-sample whole seconds jointly.
    squared = np.asarray(squared)
    if squared.ndim != 3 or squared.shape[1:] != (300, 2) or not np.isfinite(squared).all():
        raise ValueError("incomplete experiment")
    by_second = squared.reshape(len(squared), 30, 10, 2).mean(axis=2)
    rmse = np.sqrt(squared.mean(axis=1)).mean(axis=0)
    simulated = np.sqrt(by_second[:, picks].mean(axis=2)).mean(axis=0)
    return dict(ols=rmse[0], huber=rmse[1], delta=rmse[1]-rmse[0]), simulated[:,1]-simulated[:,0]


def interval(values):
    return np.quantile(values, [.025, .975]).tolist()


def direction(ci):
    return 1 if ci[0] > 0 else (-1 if ci[1] < 0 else 0)


def verdict(real, simulated):
    product = direction(real) * direction(simulated)
    return {1: "supported", -1: "contradicted", 0: "unresolved"}[product]


def evaluate(folder, name, model, curves, old):
    protocol = model["protocol"]
    _, info = cal.read_drive(folder, name, protocol)
    if info["sha256"] in old:
        raise ValueError("scan window reused")
    old.add(info["sha256"])
    with np.load(folder / (name + ".npz"), allow_pickle=False) as data:
        if not data["ref_valid"].all():
            raise ValueError("missing reference support for sampled returns")
        use = data["valid"]
        xyz = np.column_stack([data[k][use] for k in "xyz"]).astype(float)
        u = xyz / np.linalg.norm(xyz, axis=1, keepdims=True)
        velocity = np.column_stack([data["v"+k][use] for k in "xyz"])
        ideal = -np.sum(u * velocity, axis=1)
        np.testing.assert_allclose(ideal, data["ideal"][use], rtol=0, atol=1e-11)
        features = {k:data[k][use] for k in model["keys"]}
        frame, real = data["frame"][use], data["measured"][use]
        diagnostic = data["static"][use]
    indices, counts = np.unique(frame,return_counts=True)
    if len(indices)!=300 or not np.all(np.diff(indices)==1):
        raise ValueError("missing scan")
    limits = np.r_[0, np.cumsum(counts)]
    windows = [slice(i,j) for i,j in zip(limits[:-1],limits[1:],strict=True)]
    cells, _, outside = cal.model_bins(model, features)

    def score(channel):
        predictions = np.array([estimate(u[s],channel[s]) for s in windows])
        target = np.array([velocity[s].mean(axis=0) for s in windows])
        return np.sum((predictions-target[:,None,:])**2, axis=2)

    errors = {"real": [score(real)], "fixed": [], "conditional": []}
    observed = (real-ideal)[diagnostic]
    samples = {v:[] for v in VARIANTS}
    rows = []
    for seed in protocol["seeds"]:
        draws = cal.draw(model,curves,cells,[seed,int(cal.fingerprint(name)[:8],16)])
        for k in VARIANTS:
            errors[k].append(score(ideal+draws[k]))
            sample = draws[k][diagnostic]
            samples[k].append(cal.compare(np.sort(observed),sample)["w1"])
            rmse = np.sqrt(np.mean(errors[k][-1],axis=0))
            rows.append(dict(sequence=name,model=k,seed=seed,ols=rmse[0],huber=rmse[1],
                             delta=rmse[1]-rmse[0],persistent_w1=samples[k][-1]))
    result = dict(sequence=name, scan_manifest_sha256=info["sha256"], frames=len(indices),
                  sampled=info["sampled"], used=len(real), min_points=int(min(counts)),
                  persistent=int(diagnostic.sum()), outside_train_marginals=float(outside.mean()))
    picks = np.random.default_rng(20261213).integers(0,30,size=(2000,30))
    baseline, a = effect(errors["real"], picks)
    baseline["interval"] = interval(a)
    result["real"] = baseline
    for k in VARIANTS:
        stat, b = effect(errors[k],picks)
        stat.update(interval=interval(b), transfer_gap=stat["delta"]-baseline["delta"],
                    transfer_gap_interval=interval(b-a),
                    direction=verdict(baseline["interval"],interval(b)),
                    persistent_mean_w1=float(np.mean(samples[k])))
        result[k]=stat
    return result, rows


def extract(raw, folder):
    """Extract exactly the pre-listed drives, retaining strict input rejection reasons."""
    from realio import extract as read
    folder.mkdir(parents=True,exist_ok=False)
    rejected = {}
    for name in NAMES:
        if not (raw/name/"aeva").is_dir():
            raise FileNotFoundError(f"missing raw input for {name}")
        try:
            read(raw/name, folder, .30, 300, 1024, 20261213)
        except ValueError as ex:
            rejected[name] = "ValueError: "+str(ex)
    (folder/"failures.json").write_bytes((json.dumps(rejected, indent=2)+"\n").encode())


def run(training, fitted, folder, out):
    protocol = json.loads(cal.DEFAULT.read_text(encoding="utf8"))
    if hashlib.sha256(cal.DEFAULT.read_bytes().replace(b"\r\n",b"\n")).hexdigest()!=BASE_HASH:
        raise ValueError("changed sampling protocol")
    original, curves=cal.load(fitted)
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        copy=Path(temp)/"fit.npz"
        cal.fit(training,protocol,copy)
        fresh, ref=cal.load(copy)
        if fresh!=original or not np.array_equal(curves,ref):
            raise ValueError("original fit does not match frozen training inputs")
    known=protocol["training"]+[s for group in protocol["evaluation"].values() for s in group]
    if set(known) & set(NAMES):
        raise ValueError("overlapping IDs")
    old={json.loads((training/(k+".json")).read_text())["scan_manifest_sha256"] for k in known}
    failed=json.loads((folder/"failures.json").read_text(encoding="utf-8-sig"))
    if set(failed)-set(NAMES):
        raise ValueError("unrecognized rejection")
    summary=dict(protocol="fb08bda", model_sha256=hashlib.sha256(fitted.read_bytes()).hexdigest(),
                 units="m/s", drives=[], rejected={})
    scores=[]
    for name in NAMES:
        if name in failed:
            if (folder/(name+".npz")).exists():
                raise ValueError("conflicting cached drive and rejection")
            print(name,failed[name],flush=True)
            summary["rejected"][name]=failed[name]
            continue
        try:
            result,rows=evaluate(folder,name,original,curves,old)
        except ValueError as ex:
            print(name,str(ex),flush=True)
            summary["rejected"][name]=str(ex)
            continue
        summary["drives"].append(result)
        scores.extend(rows)
        print(json.dumps(result,allow_nan=False),flush=True)
    if not scores:
        raise ValueError("no usable transfer scores")
    out.mkdir(parents=True,exist_ok=False)
    cal.write_csv(out/"seeds.csv",scores)
    (out/"summary.json").write_bytes((json.dumps(summary,allow_nan=False,indent=2)+"\n").encode())


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for field in ("training","fitted","folder","out"):
        p.add_argument(field,type=Path)
    p.add_argument("--extract-from", type=Path, help="parent of new sequence directories, folder must not exist")
    args=p.parse_args()
    if args.extract_from is not None:
        extract(args.extract_from,args.folder)
    run(args.training,args.fitted,args.folder,args.out)
