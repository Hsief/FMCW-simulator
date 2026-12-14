"""Validate published sensitivity arithmetic. Standard library only."""
import argparse
import csv
import json
import math
import statistics
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT = ROOT / "docs/paper/residuals"
LENGTHS = (5, 10, 20, 30, 50)


def require(ok, why):
    if not ok:
        raise ValueError(why)


def read(folder, name, keys):
    result = {}
    with (folder / name).open(encoding="utf8", newline="") as stream:
        for row in csv.DictReader(stream):
            key = tuple(row[k] for k in keys)
            require(key not in result, f"{name} duplicate {key}")
            result[key] = row
    return result


def interval(row, prefix):
    pair = [float(row[prefix + k]) for k in ("lo", "hi")]
    require(all(map(math.isfinite, pair)) and pair[0] <= pair[1], "invalid interval")
    return pair


def sign(pair):
    return int(pair[0] > 0) - int(pair[1] < 0)


def check(folder):
    key = ("study", "drive", "scans")
    outcomes = read(folder, "intervals.csv", (*key, "arm"))
    comparisons = read(folder, "contrasts.csv", (*key, "contrast"))
    raw = read(folder, "reference.csv", ("sequence", "start_fraction"))
    train = {name for name, frac in raw if frac == "0.3"}
    ids = {"boreas-2024-12-04-" + x for x in ("14-28", "14-38", "14-44", "14-50")}
    require(train == ids and len(raw) == len({r["manifest"] for r in raw.values()}) == 18,
            "wrong development or evaluation set")
    for r in raw.values():
        require(int(r["sampled"]) == 300*1024 and int(r["last"])-int(r["first"]) == 299,
                "bad window size")
        for field, limit in (("max_ideal_diff_mps", 1e-11), ("max_v_component_diff_mps", 1e-11),
                             ("largest_10Hz_axis_rms_mps", .1)):
            require(0 <= float(r[field]) <= limit, f"{field} exceeds tolerance")
    studies = {}
    for study, fraction in (("original", "0.7"), ("matched", "0.05")):
        base = ROOT / "docs/p0" / study / "results.json"
        report = json.loads(base.read_text(encoding="utf8"))
        require(report["margin"] == .05 and len(report["windows"]) == 7, "protocol changed")
        studies[study] = report["windows"]
        for w in studies[study]:
            s = w["sequence"]
            ref = raw[s, fraction]
            require(s not in train and ref["manifest"] == w["sha256"] and int(ref["first"]) == w["first"]
                    and abs(w["first"]-w["old_first"]) >= 310, "unexpected evaluation window")
    require({w["sequence"] for w in studies["original"]} ==
            {w["sequence"] for w in studies["matched"]}, "unpaired drive sets")

    summaries = []
    for length in LENGTHS:
        counts, widths, evidence = Counter(), [], Counter()
        for study, windows in studies.items():
            for w in windows:
                prefix = (study, w["sequence"][-5:], str(length))
                real_ci = None
                for arm in (k for k, v in w.items() if isinstance(v, dict) and "direction" in v):
                    row = outcomes.pop((*prefix, arm))
                    a, b, g = [interval(row, x) for x in ("real_", "sim_", "gap_")]
                    require(real_ci is None or a == real_ci, "inconsistent recorded interval")
                    real_ci = a
                    verdict = {1: "supported", -1: "contradicted", 0: "unresolved"}[sign(a)*sign(b)]
                    ok = verdict == "supported" and max(map(abs, g)) <= .05
                    require(row["direction"] == verdict and int(row["meets_margin"]) == int(ok),
                            "wrong direction or equivalence")
                    if length == 10:
                        require(a == w["real"]["interval"] and b == w[arm]["interval"]
                                and g == w[arm]["gap_interval"] and verdict == w[arm]["direction"]
                                and ok == w[arm]["meets_margin"], "one-second outcome changed")
                    counts[verdict] += 1
                    counts["meets_margin"] += int(ok)
                    widths.append(g[1] - g[0])
                for test, point in w["contrasts"].items():
                    if test.endswith("_interval"):
                        continue
                    row = comparisons.pop((*prefix, test))
                    bounds = interval(row, "")
                    require(float(row["estimate"]) == point, "point estimate changed")
                    if length == 10:
                        require(bounds == w["contrasts"][test + "_interval"], "one-second contrast changed")
                    evidence[study + "/" + test] += int(bounds[1] < 0)
        require(len(widths) == 98, "missing treatment")
        summaries.append(dict(scans=length, **counts, median_gap_width_mps=statistics.median(widths),
                              negative_intervals=evidence))
    require(not outcomes and not comparisons, "unexpected rows")
    return dict(status="pass", scope="published summary arithmetic", windows=len(raw),
                summary=summaries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, default=DEFAULT)
    print(json.dumps(check(parser.parse_args().folder), indent=2, allow_nan=False))
