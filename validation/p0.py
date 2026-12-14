"""Seven-window Doppler resynthesis and paired velocity experiment (7c7936c)."""
import argparse
import hashlib
import json
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import scipy

if __package__:
    from . import blocks, dependence, matched, transfer
else:
    import blocks, dependence, matched, transfer

cal = transfer.cal
SHAPE = (300, 1024)
ARMS = ("fixed", "conditional", "block", "spatial_shuffle", "global_shuffle")
NEW_ARMS = ("matched2", "matched4", "matched4_spatial", "matched4_global")
PROTOCOLS = {"original":"7c7936cc930b85d8a440723570dae6c7ca89c698",
             "matched":"c6ee131a6446614cdbbca96cc6735f3467d92183"}
MARGIN = .05
OLD = dict(zip(transfer.NAMES[1:] + ["boreas-2024-12-10-12-24", "boreas-2024-12-10-12-56"],
               [700, 689, 531, 679, 533, 2227, 2248], strict=True))


def audit_window(old_first, first, fraction=.70):
    # floor(.30*N) and floor(fraction*N) for the same number of scans, including context.
    if not any(int(n*.30) == old_first and int(n*fraction) == first
               for n in range(int(old_first/.30)-1, int(old_first/.30)+6)):
        raise ValueError("unexpected start index")
    if abs(old_first-first) < 310 or (fraction == .05 and first >= old_first):
        raise ValueError("context overlaps the earlier window")


def assert_marginals(x, spatial, global_):
    np.testing.assert_array_equal(np.sort(x, axis=1), np.sort(spatial, axis=1))
    np.testing.assert_array_equal(np.sort(x, axis=None), np.sort(global_, axis=None))


def mean_stats(rows):
    # Conditional probabilities with zero denominator remain undefined.
    means, counts = {}, {}
    for key in rows[0]:
        available = [r[key] for r in rows if r[key] is not None]
        if len(available) != len(rows):
            counts[key] = len(available)
        means[key] = float(np.mean(available)) if available else None
    return dict(means=means, defined_if_incomplete=counts)


def decisions(a, b):
    gap = transfer.interval(b-a)
    direction = transfer.verdict(transfer.interval(a), transfer.interval(b))
    return dict(direction=direction, gap_interval=gap,
                meets_margin=bool(direction == "supported" and gap[0] >= -MARGIN and gap[1] <= MARGIN))


def score(u, d, target):
    pred = np.stack([transfer.estimate(ui, di) for ui, di in zip(u, d, strict=True)])
    return np.sum((pred-target[:, None, :])**2, axis=2)


def measure(folder, name, bank, model, curves, donors):
    arms = ARMS+NEW_ARMS if donors else ARMS
    fraction = .05 if donors else .70
    protocol = dict(model["protocol"])
    protocol["sampling"] = dict(protocol["sampling"], start_fraction=fraction)
    _, meta = cal.read_drive(folder, name, protocol)
    header = json.loads((folder/(name+".json")).read_text(encoding="utf8"))
    audit_window(OLD[name], header["first"], fraction)
    with np.load(folder/(name+".npz"), allow_pickle=False) as data:
        if not data["valid"].all() or not data["ref_valid"].all():
            raise ValueError("not all samples valid and covered")
        xyz = np.column_stack([data[k] for k in "xyz"]).astype(float)
        u = xyz / np.linalg.norm(xyz, axis=1, keepdims=True)
        velocity = np.column_stack([data["v"+k] for k in "xyz"])
        ideal = -np.sum(u*velocity, axis=1)
        e = data["measured"]-ideal
        if not (np.allclose(ideal, data["ideal"], rtol=0, atol=1e-11)
                and np.allclose(e, data["residual"], rtol=0, atol=1e-11)):
            raise ValueError("inconsistent reference")
        speed = data["speed"]
        cells, _, outside = cal.model_bins(model, {k:data[k] for k in model["keys"]})
        frame, static, t, observed = (data[k] for k in ("frame","static","t","measured"))
    rays = u.reshape(*SHAPE, 3)
    target = velocity.reshape(*SHAPE, 3).mean(axis=1)
    pairs = dependence.make_pairs(rays)
    summary = dict(sequence=name, first=header["first"], old_first=OLD[name], sha256=meta["sha256"],
                   median_speed=float(np.median(speed)), sampled=len(e), persistent=int(static.sum()), raw=header["raw_returns_in_window"],
                   outside=float(outside.mean()), **dependence.separations(pairs, t.reshape(SHAPE)))
    real_sorted = np.sort(e)
    persistent = np.sort(e[static])
    picks = np.random.default_rng(20261213).integers(0, 30, size=(2000,30))
    base, a = transfer.effect([score(rays, observed.reshape(SHAPE), target)], picks)
    summary["real"] = dict(**base, interval=transfer.interval(a),
                           metrics=dependence.metrics(pairs, e.reshape(SHAPE)))
    errors, rows = {k:[] for k in arms}, []
    for seed in protocol["seeds"]:
        key = [seed, int(cal.fingerprint(name)[:8],16)]
        noise = cal.draw(model, curves, cells, key)
        noise.update(blocks.draw(bank, u, frame, key))
        assert_marginals(*(noise[k].reshape(SHAPE) for k in ARMS[2:]))
        fallback = {k:noise["fallback_rate"] for k in ARMS[2:]}
        gaps = {}
        if donors:
            for arm, pool in zip(NEW_ARMS[:2], donors, strict=True):
                result = matched.draw(pool, u, frame, speed, noise["conditional"], key)
                noise[arm] = result["residual"]
                fallback[arm], gaps[arm] = result["missing_rate"], result["speed_gap"]
            rng = np.random.default_rng([*key,4])
            shuffled = noise["matched4"].copy().reshape(SHAPE)
            for scan in shuffled:
                rng.shuffle(scan)
            noise["matched4_spatial"] = shuffled.ravel()
            noise["matched4_global"] = rng.permutation(noise["matched4"])
            assert_marginals(*(noise[k].reshape(SHAPE) for k in NEW_ARMS[1:]))
            for arm in NEW_ARMS[2:]:
                fallback[arm], gaps[arm] = fallback["matched4"], gaps["matched4"]
        for k in arms:
            sample = noise[k]
            sq = score(rays, (ideal+sample).reshape(SHAPE), target)
            errors[k].append(sq)
            ols, huber = np.sqrt(sq.mean(axis=0))
            stats = dependence.metrics(pairs, sample.reshape(SHAPE))
            rows.append(dict(sequence=name, arm=k, seed=seed, ols=ols, huber=huber, delta=huber-ols,
                             fallback=fallback.get(k), speed_gap=gaps.get(k),
                             w1=float(np.mean(np.abs(np.sort(sample)-real_sorted))),
                             persistent_w1=float(np.mean(np.abs(np.sort(sample[static])-persistent))),
                             **stats))
    draws = {}
    for k in arms:
        data = [{key:v for key,v in r.items() if key not in ("arm","sequence","seed","ols","huber","delta")}
                for r in rows if r["arm"]==k]
        stat, b = transfer.effect(errors[k], picks)
        draws[k] = b
        summary[k] = dict(**stat, interval=transfer.interval(b), gap=stat["delta"]-base["delta"],
                          **decisions(a,b), **mean_stats(data))
    summary["contrasts"] = dict(
        abs_gap_change=abs(summary["block"]["gap"])-abs(summary["conditional"]["gap"]),
        abs_gap_change_interval=transfer.interval(abs(draws["block"]-a)-abs(draws["conditional"]-a)))
    for k in ARMS[3:]:
        summary["contrasts"]["block_minus_"+k] = summary["block"]["delta"]-summary[k]["delta"]
        summary["contrasts"]["block_minus_"+k+"_interval"] = transfer.interval(draws["block"]-draws[k])
    if donors:
        summary["contrasts"].update(
            matched_change=abs(summary["matched4"]["gap"])-abs(summary["block"]["gap"]),
            matched_change_interval=transfer.interval(abs(draws["matched4"]-a)-abs(draws["block"]-a)))
        for k in NEW_ARMS[2:]:
            prefix = "matched4_minus_"+k
            summary["contrasts"][prefix] = summary["matched4"]["delta"]-summary[k]["delta"]
            summary["contrasts"][prefix+"_interval"] = transfer.interval(draws["matched4"]-draws[k])
    return summary, rows


def trial(args):
    training, folder, name, study = args
    try:
        p = json.loads(cal.DEFAULT.read_text(encoding="utf8"))
        if hashlib.sha256(cal.DEFAULT.read_bytes().replace(b"\r\n", b"\n")).hexdigest()!=transfer.BASE_HASH:
            raise ValueError("unexpected training parameters")
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)/"model.npz"
            cal.fit(training, p, dest)
            model, curves = cal.load(dest)
        donors = [matched.fit(training, extended=extended) for extended in (False,True)] if study == "matched" else []
        return measure(folder, name, blocks.fit(training), model, curves, donors)
    except ValueError as exc:
        return dict(sequence=name, rejected=str(exc)), []


def run(training, folder, out, workers=1, study="original"):
    out.mkdir(parents=True,exist_ok=False)
    report = dict(protocol=PROTOCOLS[study], units="m/s",
                  numpy=np.__version__, scipy=scipy.__version__, margin=MARGIN, windows=[], rejected={})
    seen, rows = set(blocks.TRAINING.values()), []
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for item, records in pool.map(trial, [(training,folder,name,study) for name in OLD]):
            if not records:
                report["rejected"][item["sequence"]]=item["rejected"]
                print(item, flush=True)
                continue
            if item["sha256"] in seen:
                raise ValueError("repeated measurement window")
            seen.add(item["sha256"])
            report["windows"].append(item)
            rows.extend(records)
            print(item["sequence"], item["contrasts"], flush=True)
    if rows:
        cal.write_csv(out/"seeds.csv", rows)
    if len(report["windows"]) == len(OLD):
        report["median_abs_gap_change"] = float(np.median(
            [w["contrasts"]["abs_gap_change"] for w in report["windows"]]))
        if study=="matched":
            report["median_matched_change"] = float(np.median(
                [w["contrasts"]["matched_change"] for w in report["windows"]]))
    (out/"results.json").write_bytes((json.dumps(report, indent=2, allow_nan=False)+"\n").encode())
    if report["rejected"]:
        raise SystemExit("rejected windows are recorded in results.json")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for field in ("training","folder","out"):
        parser.add_argument(field,type=Path)
    parser.add_argument("--workers",type=int,default=1)
    parser.add_argument("--study",choices=tuple(PROTOCOLS),default="original")
    run(**vars(parser.parse_args()))
