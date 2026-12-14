"""Fit and test an offline conditional Doppler residual model on disjoint drives.

All residuals are in m/s, receding positive. Input samples come from realio.
Only the 'fit' command opens training drives, only 'test' opens evaluation drives.
This models a proxy residual distribution. It is not a noise-only identification.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.special import ndtri
from scipy.stats import wasserstein_distance

DEFAULT = Path(__file__).with_name("boreas_protocol.json")
NUMERIC = ("residual","measured","ideal","ideal_no_lever","ideal_at_start","frame","dt")
MODELS = ("fixed", "gaussian", "conditional")


def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, allow_nan=False).encode()).hexdigest()


def validate(protocol):
    train = protocol["training"]
    test = [s for group in protocol["evaluation"].values() for s in group]
    if not train or not test or len(set(train + test)) != len(train + test):
        raise ValueError("duplicate or overlapping sequence IDs")
    if not protocol["seeds"] or len(set(protocol["seeds"])) != len(protocol["seeds"]):
        raise ValueError("unique seeds required")
    if (not (0 < protocol["fixed_sigma"] < np.inf) or not 1 <= protocol["min_cell"]
            or protocol["quantiles"] < 2 or min(protocol["bins"]) < 1
            or protocol["features"] != ["range","quality","reflectivity","speed","omega"]
            or len(protocol["bins"]) != len(protocol["features"])):
        raise ValueError("invalid calibration specification")


def read_drive(folder, name, protocol):
    meta = json.loads((folder / (name + ".json")).read_text(encoding="utf8"))
    if (meta["sequence"] != name or not meta["scan_manifest_sha256"]
            or any(meta[k] != v for k,v in protocol["sampling"].items())):
        raise ValueError(f"unexpected extraction parameters for {name}")
    with np.load(folder / (name + ".npz"), allow_pickle=False) as source:
        data = {k: source[k] for k in (*NUMERIC,*protocol["features"],"valid","static")}
    n = meta["sample_per_scan"]*meta["frames"]
    if (any(v.shape != (n,) for v in data.values()) or
            any(data[k].dtype.kind != "b" for k in ("static","valid"))):
        raise ValueError("bad point arrays")
    eligible = data["valid"] & data["static"]
    if (eligible.sum() != meta["valid_persistent"] or not eligible.any()
            or not np.array_equal(data["frame"], np.repeat(np.arange(meta["first"],meta["first"]+meta["frames"]),
                                                           meta["sample_per_scan"]))):
        raise ValueError("mask count or frame order mismatch")
    if not np.all(np.isfinite(data["residual"][data["valid"]])):
        raise ValueError("non-finite valid residual")
    full = describe(data["residual"][data["valid"]])
    d = {k:v[eligible].astype(np.float64) for k,v in data.items()}
    if not all(np.isfinite(a).all() for a in d.values()) or not np.allclose(
            d["residual"], d["measured"]-d["ideal"], rtol=0, atol=1e-9):
        raise ValueError("invalid reference or sign")
    return d, dict(id=name, sha256=meta["scan_manifest_sha256"], frames=meta["frames"],
                   sampled=n, valid=int(data["valid"].sum()), all_valid=full, persistent=int(eligible.sum()))


def describe(errors):
    e = np.asarray(errors, dtype=float)
    q = np.quantile(e, [.01,.05,.50,.95,.99])
    return dict(n=int(e.size), mean=float(e.mean()), rmse=float(np.sqrt(np.mean(e*e))),
                std=float(e.std()), abs_p95=float(np.quantile(abs(e), .95)),
                over_05=float(np.mean(abs(e)>.5)), over_1=float(np.mean(abs(e)>1)),
                **dict(zip(("q01","q05","median","q95","q99"),map(float,q))))


def time_stats(errors, frame):
    # Mean of all ordered off-diagonal products for two distinct points
    # from a common frame, divided by the pooled point variance.
    ids, group = np.unique(frame, return_inverse=True)
    n = np.bincount(group).astype(float)
    e = np.asarray(errors)-np.mean(errors)
    s = np.bincount(group, weights=e)
    m = s/n
    denom = (n*(n-1)).sum() * np.mean(e*e)
    adjacent = np.diff(ids)==1
    a,b = m[:-1][adjacent], m[1:][adjacent]
    return dict(same_frame_pair=float((s@s-e@e)/denom) if denom>0 else None,
                adjacent_frame_means=float(np.corrcoef(a,b)[0,1]) if len(a)>1 and a.std() and b.std() else None,
                adjacent_pairs=len(a))


def model_bins(model, covariates):
    n = len(covariates[model["keys"][0]])
    ids = np.zeros(n, dtype=np.int64)
    outside = np.zeros(n, dtype=bool)
    bins = {}
    for key in model["keys"]:
        x = np.asarray(covariates[key],dtype=float)
        if x.shape != (n,) or not np.isfinite(x).all():
            raise ValueError(f"expected finite 1D {key}")
        edges = model["edges"][key]
        outside |= (x < edges[0]) | (x > edges[-1])
        bins[key] = np.searchsorted(edges[1:-1], x, side="right")
        ids = ids * (len(edges)-1) + bins[key]
    return ids, bins, outside


def fit_curve(data, p):
    # Equal-frequency boundaries and sparse-cell fallback use training only.
    model = dict(keys=p["features"], edges={}, mean=float(data["residual"].mean()),
                 sigma=float(data["residual"].std()), fixed_sigma=p["fixed_sigma"])
    for key, count in zip(p["features"],p["bins"],strict=True):
        edges = np.unique(np.quantile(data[key], np.linspace(0,1,count+1)))
        if len(edges)==1:
            edges = np.repeat(edges,2)
        model["edges"][key] = edges.tolist()
    ids, _, _ = model_bins(model,data)
    counts = np.bincount(ids)
    active = np.flatnonzero(counts>=p["min_cell"])
    model["cell_ids"] = active.tolist()
    grid = (np.arange(p["quantiles"])+.5)/p["quantiles"]
    e = data["residual"]
    order = np.argsort(ids,kind="stable")
    ends = np.cumsum(counts)
    curves = [np.quantile(e,grid)]
    for cell in active:
        curves.append(np.quantile(e[order[ends[cell]-counts[cell]:ends[cell]]], grid))
    return model, np.stack(curves)


def lookup(model, ids):
    active = np.asarray(model["cell_ids"], dtype=np.int64)
    lut = np.zeros(1+max(ids.max(initial=0),active.max(initial=0)),dtype=np.int64)
    lut[active] = 1+np.arange(len(active))
    return lut[ids]


def draw(model, curves, ids, seed):
    # Shared uniforms across model variants for paired Monte Carlo comparisons.
    u = np.random.default_rng(seed).random(len(ids))
    z = ndtri(np.maximum(u, np.finfo(float).eps))
    idx = lookup(model, ids)
    return {"fixed": model["fixed_sigma"]*z, "gaussian": model["mean"]+model["sigma"]*z,
            "conditional": curves[idx,(u*curves.shape[1]).astype(int)]}


def simulate(model_file, covariates, ideal, seed):
    """Conditional resynthesis. No measured Doppler is an input to this function."""
    model, curves = load(model_file)
    ids, _, _ = model_bins(model, covariates)
    if np.shape(ideal)!=ids.shape or not np.isfinite(ideal).all():
        raise ValueError("ideal velocity and covariates must be finite and aligned")
    return ideal + draw(model, curves, ids, seed)["conditional"]


def load(path):
    with np.load(path, allow_pickle=False) as obj:
        model = json.loads(obj["metadata"].item())
        curves = obj["curves"]
    if (curves.shape != (len(model["cell_ids"])+1,model["protocol"]["quantiles"]) or
            not np.isfinite(curves).all() or (np.diff(curves,axis=1)<0).any()):
        raise ValueError("corrupt quantile table")
    return model, curves


def fit(folder, protocol, output):
    validate(protocol)
    records = [read_drive(folder,s,protocol) for s in protocol["training"]]
    meta = [m for _,m in records]
    if len(set(m["sha256"] for m in meta)) != len(meta):
        raise ValueError("identical source scans under different training IDs")
    pooled = {k:np.concatenate([d[k] for d,_ in records]) for k in [*protocol["features"],"residual"]}
    model, curves = fit_curve(pooled, protocol)
    model.update(protocol=protocol, training=meta, train_stats=describe(pooled["residual"]))
    with output.open("xb") as f:
        np.savez_compressed(f, metadata=json.dumps(model,allow_nan=False), curves=curves)
    return model


def compare(sorted_real, synthetic):
    # For equally weighted samples of equal size this is exact 1D empirical W1.
    s = np.sort(synthetic)
    if len(sorted_real)!=len(s):
        raise ValueError("unpaired sample count")
    ks = max(np.abs(np.searchsorted(sorted_real,x,side="right")-
                    np.searchsorted(s,x,side="right")).max() for x in (s,sorted_real))
    return {"w1":float(np.abs(sorted_real-s).mean()), "ks":float(ks/len(s))}


def write_csv(path, data):
    with path.open("x",newline="",encoding="utf8") as f:
        w=csv.DictWriter(f, list(data[0]),lineterminator="\n")
        w.writeheader()
        w.writerows(data)


def test_model(folder, protocol, model_file, output):
    validate(protocol)
    model, curves = load(model_file)
    if fingerprint(protocol)!=fingerprint(model["protocol"]):
        raise ValueError("the protocol changed after fitting")
    used = {m["sha256"] for m in model["training"]}
    output.mkdir(parents=True,exist_ok=False)
    rows, strata, cdf, meta = [],[],[],[]
    for group,names in protocol["evaluation"].items():
        for name in names:
            d, info = read_drive(folder,name,protocol)
            if info["sha256"] in used:
                raise ValueError("a source drive was reused")
            used.add(info["sha256"])
            ids,bins,outside = model_bins(model,d)
            e = d["residual"]
            info.update(group=group, outside_train_marginals=float(outside.mean()),
                        fallback=float(np.mean(lookup(model,ids)==0)),
                        start_time_only=describe(d["measured"]-d["ideal_at_start"]),
                        lever_omitted=describe(d["measured"]-d["ideal_no_lever"]))
            meta.append(info)
            order = np.sort(e)
            coord = dict(group=group,sequence=name)
            def report(variant,seed,values):
                rows.append(dict(**coord,variant=variant,seed=seed,**describe(values),
                                 **time_stats(values,d["frame"]),
                                 **(compare(order,values) if variant!="real" else dict(w1=0.,ks=0.))))
            report("real","",e)
            samples = [draw(model,curves,ids,[seed,int(fingerprint(name)[:8],16)])
                       for seed in protocol["seeds"]]
            for seed,variants in zip(protocol["seeds"],samples,strict=True):
                for variant,values in variants.items():
                    report(variant,seed,values)
            grid = np.linspace(-2,2,401)
            def ecdf(x):
                return np.searchsorted(np.sort(x),grid,side="right") / len(x)
            ecdfs={"real":ecdf(e)}
            for variant in MODELS:
                ecdfs[variant] = np.mean([ecdf(s[variant]) for s in samples],axis=0)
            cdf.extend(dict(**coord,x=float(x),**{k:float(v[i]) for k,v in ecdfs.items()})
                       for i,x in enumerate(grid))
            for key,col in bins.items():
                for idx in np.unique(col):
                    use = col==idx
                    real = e[use]
                    edges = model["edges"][key]
                    record = dict(**coord,feature=key,bin=int(idx),lower=edges[idx],upper=edges[idx+1],
                                  sample_min=float(d[key][use].min()),sample_max=float(d[key][use].max()),
                                  **describe(real))
                    for variant in MODELS:
                        record[variant+"_w1"] = float(np.mean([
                            wasserstein_distance(real, s[variant][use]) for s in samples]))
                    strata.append(record)
            print(name, info["persistent"], "W1", {key: np.mean([r["w1"] for r in rows
                  if r["sequence"]==name and r["variant"]==key]) for key in MODELS},flush=True)
    write_csv(output/"scores.csv",rows)
    write_csv(output/"strata.csv",strata)
    write_csv(output/"cdf.csv",cdf)
    summary=dict(protocol_hash=fingerprint(protocol),model=model,evaluation=meta,numpy=np.__version__)
    (output/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False)+"\n",encoding="utf8")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command",choices=["fit","test"])
    parser.add_argument("inputs",type=Path)
    parser.add_argument("model",type=Path)
    parser.add_argument("--protocol",type=Path,default=DEFAULT)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    spec=json.loads(args.protocol.read_text(encoding="utf8"))
    if args.command=="fit":
        trained=fit(args.inputs,spec,args.model)
        print("Fitted cells",len(trained["cell_ids"]),"train",trained["train_stats"])
    else:
        if not args.output:
            parser.error("test requires --output")
        test_model(args.inputs,spec,args.model,args.output)
