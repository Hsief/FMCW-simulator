"""Recompute P0/P0b aggregate arithmetic from public files using only Python 3.11+.

Run python docs/examples/check_p0.py from a checkout, or use --original and
--matched to select two fresh result folders. This checks published evidence
for internal consistency. Scan hashes, individual solver outputs, raw marginal
identity and bootstrap endpoints require a separate replay on private inputs.
"""
import argparse
import csv
import itertools
import json
import math
from pathlib import Path
import re
import statistics


DEFAULT = Path(__file__).resolve().parents[1] / "p0"
PROTOCOLS = {"original": "7c7936cc930b85d8a440723570dae6c7ca89c698",
             "matched": "c6ee131a6446614cdbbca96cc6735f3467d92183"}
PREVIOUS = {"boreas-2024-12-" + name: first for name, first in (
    ("04-14-59", 700), ("04-15-04", 689), ("04-15-10", 531), ("04-15-19", 679),
    ("04-15-24", 533), ("10-12-24", 2227), ("10-12-56", 2248))}
N = 300 * 1024
SEEDS = (17, 29, 43, 61, 83)
BASE = ("fixed", "conditional", "block", "spatial_shuffle", "global_shuffle")
EXTRA = ("matched2", "matched4", "matched4_spatial", "matched4_global")
PAIRS = ("near", "far", "lag1")
METRICS = {"tail_rate", "p99_abs", "p999_abs", "burst_p95"} | {
    f"{k}_{v}" for k in PAIRS for v in ("n", "corr", "joint", "conditional")}
MEANS = METRICS | {"fallback", "speed_gap", "w1", "persistent_w1"}


def require(ok, where):
    if not ok:
        raise ValueError(where)


def unique(items):
    d = dict(items)
    require(len(d) == len(items), "duplicate JSON field")
    return d


def finite(x):
    return type(x) in (float, int) and math.isfinite(x)


def compare(x, expected, where):
    if expected is None:
        require(x is None, where + " must be missing")
    else:
        require(finite(x) and math.isclose(x, expected, rel_tol=1e-14, abs_tol=1e-13),
                f"{where}: observed {x}, recomputed {expected}")


def sign(bounds):
    lo, hi = bounds
    require(finite(lo) and finite(hi) and lo <= hi, f"invalid bounds {bounds}")
    return 1 if lo > 0 else -1 if hi < 0 else 0


def rows(path, arms):
    records = {}
    with path.open(encoding="utf8", newline="") as f:
        reader = csv.DictReader(f, strict=True)
        fields = MEANS | {"sequence", "arm", "seed", "ols", "huber", "delta"}
        require(set(reader.fieldnames) == fields and len(reader.fieldnames) == len(fields),
                f"{path} column set")
        for r in reader:
            key = r.pop("sequence"), r.pop("arm"), int(r.pop("seed"))
            require(key not in records and None not in r, f"duplicate or extra column {key}")
            values = {k: None if v == "" else float(v) for k, v in r.items()}
            require(all(v is None or finite(v) for v in values.values()), f"nonfinite seed {key}")
            require(values["ols"] >= 0 and values["huber"] >= 0, f"negative RMSE {key}")
            compare(values["delta"], values["huber"] - values["ols"], f"seed effect {key}")
            records[key] = values
    require(set(records) == set(itertools.product(PREVIOUS, arms, SEEDS)), f"{path} incomplete design")
    return records


def metrics(x, real, where):
    require(0 <= x["p99_abs"] <= x["p999_abs"] and 0 <= x["burst_p95"] <= 1, where)
    tails = x["tail_rate"] * N
    require(0 <= tails <= N and abs(tails - round(tails)) < 1e-8, where + " tail count")
    for k in PAIRS:
        n, corr, joint, cond = [x[k+"_"+v] for v in ("n", "corr", "joint", "conditional")]
        require(n == real[k+"_n"] and n == int(n) and 0 < n <= N - 1024*(k == "lag1"),
                where + " geometry pair count " + k)
        require(corr is None or -1 <= corr <= 1, where + " correlation " + k)
        both = round(joint*n)
        require(abs(joint*n - both) < 1e-8 and 0 <= both <= round(tails), where + " joint " + k)
        if both:
            require(cond is not None and 0 < cond <= 1, where + " missing conditional " + k)
            source = round(both / cond)
            require(both <= source <= min(round(tails), n), where + " tail pairs " + k)
            compare(cond, both / source, where + " conditional " + k)
        else:
            require(cond is None or (cond == 0 and tails > 0), where + " empty tail pairs " + k)


def check_arm(w, arm, table):
    key = w["sequence"] + "/" + arm
    r, a = w["real"], w[arm]
    group = [table[w["sequence"], arm, s] for s in SEEDS]
    for seed, row in zip(SEEDS, group, strict=True):
        metrics(row, r["metrics"], key + "/" + str(seed))
        require(row["w1"] >= 0 and row["persistent_w1"] >= 0, key + " W1")
        require((row["fallback"] is None) == (arm in ("fixed", "conditional")), key + " fallback")
        require((row["speed_gap"] is not None) == (arm in EXTRA), key + " matching")
        if row["fallback"] is not None:
            k = row["fallback"] * N
            require(0 <= k <= N and abs(k - round(k)) < 1e-8, key + " fallback count")
        if row["speed_gap"] is not None:
            require(row["speed_gap"] >= 0, key + " speed gap")
    require(set(a["means"]) == MEANS, key + " metric set")
    counts = {}
    for k in MEANS | {"ols", "huber", "delta"}:
        defined = [x[k] for x in group if x[k] is not None]
        if len(defined) < len(group):
            counts[k] = len(defined)
        observed = (a["means"] if k in MEANS else a)[k]
        compare(observed, statistics.fmean(defined) if defined else None, key + " mean " + k)
    require(a["defined_if_incomplete"] == counts, key + " defined counts")
    delta = statistics.fmean(x["huber"] - x["ols"] for x in group)
    gap = delta - (r["huber"] - r["ols"])
    compare(a["gap"], gap, key + " gap")
    verdict = {-1: "contradicted", 0: "unresolved", 1: "supported"}[
        sign(a["interval"]) * sign(r["interval"])]
    require(a["direction"] == verdict, key + " direction")
    sign(a["gap_interval"])
    passes = verdict == "supported" and max(map(abs, a["gap_interval"])) <= .05
    require(a["meets_margin"] is passes, key + " margin")
    return delta, abs(gap)


def check_window(w, arms, table):
    name, r = w["sequence"], w["real"]
    require(w["sampled"] == N and w["raw"] >= N and 0 < w["persistent"] <= N, name + " counts")
    require(0 <= w["outside"] <= 1 and w["median_speed"] >= 0, name + " support")
    require(r["ols"] >= 0 and r["huber"] >= 0, name + " real RMSE")
    compare(r["delta"], r["huber"] - r["ols"], name + " real effect")
    require(set(r["metrics"]) == METRICS, name + " real metrics")
    metrics(r["metrics"], r["metrics"], name)
    results = {k: check_arm(w, k, table) for k in arms}
    contrasts = {"abs_gap_change": results["block"][1] - results["conditional"][1]}
    controls = [("block", "spatial_shuffle", "global_shuffle")]
    if "matched4" in arms:
        contrasts["matched_change"] = results["matched4"][1] - results["block"][1]
        controls.append(("matched4", "matched4_spatial", "matched4_global"))
    for source, spatial, global_ in controls:
        for target in (spatial, global_):
            contrasts[source+"_minus_"+target] = results[source][0] - results[target][0]
            preserved = {"w1", "p99_abs", "p999_abs", "tail_rate", "fallback", "speed_gap"}
            if target == spatial:
                preserved.add("burst_p95")
            for seed, k in itertools.product(SEEDS, preserved):
                compare(table[name, target, seed][k], table[name, source, seed][k],
                        f"{name}/{target}/{seed} shuffle invariant {k}")
    for key, value in contrasts.items():
        compare(w["contrasts"][key], value, name + " " + key)
        sign(w["contrasts"][key+"_interval"])
    return contrasts


def check(study, folder, windows):
    doc = json.loads((folder/"results.json").read_text(encoding="utf8"), object_pairs_hook=unique)
    require(doc["protocol"] == PROTOCOLS[study] and doc["margin"] == .05 and doc["units"] == "m/s",
            study + " protocol")
    require(doc["rejected"] == {} and len(doc["windows"]) == len(PREVIOUS), study + " missing window")
    data = {w["sequence"]: w for w in doc["windows"]}
    require(data.keys() == PREVIOUS.keys(), study + " wrong drives")
    windows.append(data)
    arms = BASE if study == "original" else BASE + EXTRA
    table = rows(folder/"seeds.csv", arms)
    contrasts = [check_window(w, arms, table) for w in data.values()]
    summary = dict(windows=len(data), sampled=N*len(data), seed_rows=len(table), arms={})
    for k in arms:
        checks = [w[k] for w in data.values()]
        counts = {s: sum(c["direction"] == s for c in checks)
                  for s in ("supported", "contradicted", "unresolved")}
        summary["arms"][k] = dict(**counts, meets_margin=sum(c["meets_margin"] for c in checks))
    for k in ("abs_gap_change", "matched_change"):
        if k in contrasts[0]:
            value = statistics.median(x[k] for x in contrasts)
            compare(doc["median_"+k], value, study + " median " + k)
            summary["median_"+k] = value
    return summary


def run(original, matched):
    windows = []
    summary = {k: check(k, folder, windows) for k, folder in (("original", original), ("matched", matched))}
    hashes = set()
    for name, old in PREVIOUS.items():
        for study in windows:
            w = study[name]
            require(w["old_first"] == old, name + " previous window")
            digest = w["sha256"]
            require(re.fullmatch("[0-9a-f]{64}", digest) and digest not in hashes, name + " manifest")
            hashes.add(digest)
        lo, hi = windows[1][name]["first"], windows[0][name]["first"]
        require(lo >= 5 and old - lo >= 310 and hi - old >= 310, name + " overlapping context")
        require(any((n*5//100, n*30//100, n*70//100) == (lo, old, hi)
                    for n in range(hi+306, (old+1)*100//30+1)), name + " inconsistent scan starts")
    return dict(status="pass", scope="aggregate arithmetic with supplied bootstrap intervals",
                unique_manifests=len(hashes), **summary)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for key in PROTOCOLS:
        cli.add_argument("--"+key, type=Path, default=DEFAULT/key)
    print(json.dumps(run(**vars(cli.parse_args())), indent=2, allow_nan=False))
