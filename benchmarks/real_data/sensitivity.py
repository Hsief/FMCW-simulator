"""Paired moving-estimator contrasts under several non-overlapping block sizes.

The donor sampler always uses ten scans. Only the bootstrap block length changes.
"""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

if __package__:
    from .replay import STUDIES, load_reference, require
else:
    from replay import STUDIES, load_reference, require


LENGTHS = (5, 10, 20, 30, 50)
REPLICATES = 2000
MARGIN = .05
SEED = 20261213


def deltas(errors, length, ids):
    n = len(errors)
    if (errors.shape != (n, 300, 2) or n not in (1, 5) or not np.isfinite(errors).all()
            or (errors < 0).any() or 300 % length or ids.shape != (REPLICATES, 300 // length)):
        raise ValueError("invalid frame losses or block IDs")
    # Average squared errors over scans within each contiguous block.
    # Sampling each block once is equivalent to weighting each frame once.
    group = errors.reshape(n, -1, length, 2).mean(axis=2)
    rmse = np.sqrt(group[:, ids].mean(axis=2)).mean(axis=0)
    return rmse[:, 1] - rmse[:, 0]


def limits(x):
    return np.percentile(x, [2.5, 97.5]).tolist()


def classify(real, sim, gap):
    def sign(x):
        return int(x[0] > 0) - int(x[1] < 0)
    direction = {1: "supported", -1: "contradicted", 0: "unresolved"}[sign(real) * sign(sim)]
    return direction, direction == "supported" and -MARGIN <= gap[0] <= gap[1] <= MARGIN


def resample(study, ref, arrays, length):
    count = 300 // length
    ids = np.random.default_rng(SEED).integers(0, count, size=(REPLICATES, count))
    common = dict(study=study, drive=ref["sequence"][-5:], scans=length)
    a = deltas(arrays["real"], length, ids)
    ra = limits(a)
    if length == 10:
        require(ra == ref["real"]["interval"], "recorded interval changed")
    arms = []
    values = {}
    for arm in STUDIES[study]:
        b = values[arm] = deltas(arrays[arm], length, ids)
        rb, gap = limits(b), limits(b - a)
        direction, same = classify(ra, rb, gap)
        if length == 10:
            old = ref[arm]
            require(rb == old["interval"] and gap == old["gap_interval"] and
                    direction == old["direction"] and same == old["meets_margin"],
                    f"published interval or decision changed for {arm}")
        arms.append(dict(**common, arm=arm, real_lo=ra[0], real_hi=ra[1], sim_lo=rb[0],
                         sim_hi=rb[1], gap_lo=gap[0], gap_hi=gap[1], direction=direction,
                         meets_margin=int(same)))

    # Include the original contrasts in the follow-up windows, as in p0.py.
    contrasts = {
        "abs_gap_change": abs(values["block"] - a) - abs(values["conditional"] - a),
        "block_minus_spatial_shuffle": values["block"] - values["spatial_shuffle"],
        "block_minus_global_shuffle": values["block"] - values["global_shuffle"],
    }
    if study == "matched":
        b = values["matched4"]
        contrasts.update(matched_change=abs(b - a) - abs(values["block"] - a),
                         matched4_minus_matched4_spatial=b - values["matched4_spatial"],
                         matched4_minus_matched4_global=b - values["matched4_global"])
    rows = []
    for key, distribution in contrasts.items():
        lo, hi = limits(distribution)
        if length == 10:
            require([lo, hi] == ref["contrasts"][key + "_interval"], key + " changed")
        rows.append(dict(**common, contrast=key, estimate=ref["contrasts"][key], lo=lo, hi=hi))
    return arms, rows


def save(path, rows):
    with path.open("x", newline="", encoding="utf8") as f:
        w = csv.DictWriter(f, list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def run(cache, out):
    done = json.loads((cache / "complete.json").read_text(encoding="utf8"))
    arms, contrasts = [], []
    for study, names in STUDIES.items():
        require(done[study]["seed_rows"] == 7 * 5 * len(names), "incomplete replay")
        for ref in load_reference(study)["windows"]:
            with np.load(cache / (study + "_" + ref["sequence"] + ".npz"), allow_pickle=False) as z:
                require(z.files == ["real", *names], "expected all inputs")
                errors = {k: z[k] for k in z.files}
            for length in LENGTHS:
                scores, tests = resample(study, ref, errors, length)
                arms.extend(scores)
                contrasts.extend(tests)
    out.mkdir(exist_ok=False, parents=True)
    save(out / "intervals.csv", arms)
    save(out / "contrasts.csv", contrasts)
    print(f"Reproduced all ten-scan intervals. Exported {len(arms)} rows and {len(contrasts)} contrasts.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("out", type=Path)
    run(**vars(parser.parse_args()))
