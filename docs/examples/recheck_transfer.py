"""Read-only independent replay of docs/reliability/PROTOCOL.md (round 1).

Run with RAW_ROOT EXTRACTED_FOLDER FITTED_NPZ RESULT_JSON (summary.json).
Requires NumPy and SciPy. Checks sampled raw returns, reference motion, 3-D
velocity effects, paired intervals and decisions. Model fitting and the
secondary persistence diagnostic are outside this audit.
"""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy.linalg import svd
from scipy.special import erfinv

NAMES = [
    "boreas-2024-12-04-" + s
    for s in ("14-34", "14-59", "15-04", "15-10", "15-19", "15-24")
]
SEEDS = (17, 29, 43, 61, 83)
dt = 1e-6


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def scan_index(path):
    scans = sorted((path / "aeva").glob("*.bin"))
    a = np.loadtxt(
        path / "applanix/aeva_poses.csv", delimiter=",", skiprows=1, usecols=(0,)
    )
    ids = np.array([int(s.stem) for s in scans])
    if len(a) != len(ids):
        raise ValueError(f"{len(ids)} binary frames vs {len(a)} Aeva pose times")

    return scans, ids, a


def refdata(path):
    scans, ids, a = scan_index(path)
    if not np.array_equal(ids, a):
        raise ValueError(f"{sum(ids!=a)} Aeva pose/grid mismatches")
    if np.any(abs(0.1 - dt * np.diff(ids)) >= 0.002):
        raise ValueError("10Hz timestamps")
    g = np.loadtxt(
        path / "applanix/gps_post_process.csv",
        delimiter=",",
        skiprows=1,
        usecols=tuple(range(13)),
    )
    epoch = ids[0] * dt
    times = g[:, 0] - epoch
    if (not np.all(np.isfinite(g))) or np.any(abs(np.diff(times) - 0.005) >= 0.001):
        raise ValueError("reference 200 Hz check")
    t0 = dt * (ids - ids[0])
    if times[0] > t0[0] or times[-1] < t0[-1]:
        raise ValueError("incomplete reference coverage")
    T = np.linalg.solve(
        np.loadtxt(path / "calib/T_aeva_lidar.txt").T,
        np.loadtxt(path / "calib/T_applanix_lidar.txt").T,
    ).T
    x, y, z = g[:, 4:7].T
    r, p, h = g[:, 7:10].T
    # column vectors: Rz(h) Ry(p) Rx(r) on local velocity.
    y, z = y * np.cos(r) - z * np.sin(r), z * np.cos(r) + y * np.sin(r)
    x, z = x * np.cos(p) + z * np.sin(p), z * np.cos(p) - x * np.sin(p)
    x, y = x * np.cos(h) - y * np.sin(h), x * np.sin(h) + y * np.cos(h)
    w1, w2, w3 = g[:, [12, 11, 10]].T
    l1, l2, l3 = T[:3, 3]
    velocity = (
        np.stack(
            [x + w2 * l3 - w3 * l2, y + w3 * l1 - w1 * l3, z + w1 * l2 - w2 * l1],
            axis=1,
        )
        @ T[:3, :3]
    )

    return scans, t0, times, velocity, np.column_stack((w1, w2, w3)) @ T[:3, :3]


def solve(A, b):
    U, s, vt = svd(A, full_matrices=False, check_finite=True, lapack_driver="gesvd")
    require(s[-1] > 1e-12 * s[0], "rank-deficient frame")
    return vt.T @ ((U.T @ b) / s)


def estimate(A, b):
    ols = huber = solve(A, b)
    for _ in range(10):
        sw = np.sqrt(0.15 / np.maximum(0.15, np.abs(b - A @ huber)))
        huber = solve(sw[:, None] * A, sw * b)
    return np.stack([ols, huber])


def read_window(path, out):
    names, t0, tv, v, w = refdata(path)
    with np.load(out / (path.name + ".npz"), allow_pickle=False) as f:
        npz = {
            k: f[k].reshape(300, 1024)
            for k in "frame point measured valid ref_valid x y z vx vy vz quality reflectivity t range speed omega ideal".split()
        }
    require(
        npz["ref_valid"].all() and npz["valid"].all(),
        "round 1 expects complete support",
    )
    start = int(0.30 * len(names))
    max_diff = 0
    matrices = []
    reference = []
    for j in range(300):
        k = start + j
        require(np.all(npz["frame"][j] == k), "wrong frame")
        # Independent binary indexing by stride, no field-name lookup.
        raw = np.fromfile(names[k], dtype="<f4").reshape(-1, 10)
        gen = np.random.default_rng([20261213, int(names[k].stem)])
        selected = np.sort(gen.choice(len(raw), size=1024, replace=False))
        np.testing.assert_array_equal(npz["point"][j], selected)
        pts = raw[selected].astype(float)
        xyz = pts[:, :3]
        for ii, key in enumerate(
            ["x", "y", "z", "measured", None, "quality", "reflectivity"]
        ):
            if key:
                np.testing.assert_array_equal(npz[key][j], pts[:, ii])
        mag = np.linalg.norm(xyz, axis=1)
        valid = np.all(np.isfinite(pts[:, [0, 1, 2, 3, 5, 6]]), axis=1) & (mag > 0)
        np.testing.assert_array_equal(valid, npz["valid"][j])
        t = t0[k] + pts[:, 7] * 1e-9
        np.testing.assert_allclose(npz["t"][j], t, rtol=0, atol=1e-11)
        ind = np.searchsorted(tv, t, side="left")
        require(np.min(ind) > 0 and np.max(ind) < len(tv), "unsupported time")
        wt = ((t - tv[ind - 1]) / (tv[ind] - tv[ind - 1]))[:, None]
        vi = (1 - wt) * v[ind - 1] + wt * v[ind]
        named = np.stack([npz[key][j] for key in ("vx", "vy", "vz")], axis=1)
        require(np.isfinite(named).all(), "non-finite extracted reference")
        max_diff = max(max_diff, abs(named - vi).max())

        wi = (1 - wt) * w[ind - 1] + wt * w[ind]
        for field, val in [
            ("range", mag),
            ("speed", np.linalg.norm(vi, axis=1)),
            ("omega", np.linalg.norm(wi, axis=1)),
        ]:
            np.testing.assert_allclose(npz[field][j], val, rtol=0, atol=1e-11)
        matrices.append(-xyz / mag[:, None])
        reference.append(vi)
    require(max_diff <= 1e-11, "reference velocity mismatch")
    return npz, np.array(matrices), np.array(reference), float(max_diff)


def noise(name, npz, model, curves):
    edges = [np.asarray(model["edges"][k]) for k in model["keys"]]
    coords = [np.digitize(npz[k], e[1:-1]) for k, e in zip(model["keys"], edges)]
    dims = [len(e) - 1 for e in edges]
    ranks = np.zeros(np.prod(dims), dtype=int)
    ranks[model["cell_ids"]] = np.arange(len(model["cell_ids"])) + 1
    row = ranks[np.ravel_multi_index(tuple(coords), tuple(dims))]
    key = int.from_bytes(hashlib.sha256(json.dumps(name).encode()).digest()[:4], "big")
    for seed in SEEDS:
        rv = np.random.Generator(np.random.PCG64([seed, key])).uniform(size=row.shape)
        yield "fixed", 0.1 * 2**0.5 * erfinv(2 * rv - 1)
        yield "conditional", curves[row, np.floor(rv * 2048).astype(int)]


def ci(vals):
    return np.quantile(vals, [0.025, 0.975]).tolist()


def sign(band):
    return 1 if band[0] > 0 else -1 if band[1] < 0 else 0


def audit(path, out, model, curves, record):
    data, A, vi, diff = read_window(path, out)
    ideal = (A * vi).sum(axis=2)
    np.testing.assert_allclose(data["ideal"], ideal, rtol=0, atol=1e-11)
    real = data["measured"]
    target = vi.mean(axis=1)

    def score(b):
        estimated = np.array([estimate(a, y) for a, y in zip(A, b)])
        return np.sum((estimated - target[:, None, :]) ** 2, axis=2)

    errors = {"real": [score(real)], "fixed": [], "conditional": []}
    for arm, residual in noise(path.name, data, model, curves):
        errors[arm].append(score(ideal + residual))
    draws = np.random.default_rng(20261213).choice(30, size=(2000, 30), replace=True)
    directions = {}
    discrepancy = []
    for arm, err in errors.items():
        blocks = np.array(err).reshape(-1, 30, 10, 2).mean(axis=2)
        rm = np.sqrt(blocks.mean(axis=1)).mean(axis=0)
        bs = np.sqrt(blocks[:, draws, :].mean(axis=2)).mean(axis=0)
        effect = bs[:, 1] - bs[:, 0]
        delta = rm[1] - rm[0]
        stats = dict(ols=rm[0], huber=rm[1], delta=delta, interval=ci(effect))
        if arm == "real":
            baseline = delta
            baseline_effect = effect
        else:
            stats.update(
                transfer_gap=delta - baseline,
                transfer_gap_interval=ci(effect - baseline_effect),
            )
            vote = sign(ci(baseline_effect)) * sign(ci(effect))
            directions[arm] = {0: "unresolved", 1: "supported", -1: "contradicted"}[
                vote
            ]
            require(
                directions[arm] == record[arm]["direction"], "decision disagreement"
            )
        for key, actual in stats.items():
            expected = np.asarray(record[arm][key], dtype=float)
            require(expected.shape == np.shape(actual), "wrong result dimensions")
            np.testing.assert_allclose(
                actual,
                expected,
                atol=1e-10,
                rtol=0,
                equal_nan=False,
                err_msg=f"{path.name}/{arm}/{key}",
            )
            discrepancy.extend(np.atleast_1d(abs(expected - actual)).tolist())
    return dict(
        sequence=path.name,
        velocity_max_abs=diff,
        max_abs=max(discrepancy),
        scalars=len(discrepancy),
        sign_rmse=[float(np.sqrt(np.mean((real - s * ideal) ** 2))) for s in (1, -1)],
        directions=directions,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("raw_root", "extracted_folder", "fitted_npz", "result_json"):
        parser.add_argument(key, type=Path)
    args = parser.parse_args()
    out = args.extracted_folder
    summary = json.loads(args.result_json.read_text(encoding="utf-8-sig"))
    require(
        summary["protocol"] == "fb08bda" and summary["units"] == "m/s",
        "wrong result protocol",
    )
    failures = json.loads((out / "failures.json").read_text(encoding="utf-8-sig"))
    require(
        failures
        == summary["rejected"]
        == {NAMES[0]: "ValueError: Unmatched scan and aeva_poses timestamps"},
        "changed rejection list",
    )
    require(not (out / (NAMES[0] + ".npz")).exists(), "conflicting cached drive")
    _, ids, poses = scan_index(args.raw_root / NAMES[0])
    require(
        len(ids) == 1842
        and np.count_nonzero(ids != poses) == 1651
        and np.array_equal(np.unique(poses - ids), np.arange(-9, 1)),
        "unexpected rejected-drive timestamps",
    )
    print(
        "14-34 rejected: 1651 of 1842 timestamps disagree (pose minus scan: -9 to 0 us)",
        flush=True,
    )
    # The primary pipeline checks a fresh numerical fit. NPZ serialization may differ.
    with np.load(args.fitted_npz, allow_pickle=False) as f:
        model = json.loads(f["metadata"].item())
        curves = f["curves"]
    require(
        model["keys"] == ["range", "quality", "reflectivity", "speed", "omega"]
        and model["fixed_sigma"] == 0.1,
        "unexpected model",
    )
    require(
        curves.shape == (1 + len(model["cell_ids"]), 2048)
        and np.isfinite(curves).all(),
        "invalid curves",
    )
    require(
        [item["sequence"] for item in summary["drives"]] == NAMES[1:],
        "changed evaluation cohort",
    )
    rows = []
    for record in summary["drives"]:
        require(
            record["sampled"] == record["used"] == 307200
            and record["frames"] == 300
            and record["min_points"] == 1024,
            "changed support",
        )
        row = audit(args.raw_root / record["sequence"], out, model, curves, record)
        print(json.dumps(row, allow_nan=False), flush=True)
        rows.append(row)
    print(
        json.dumps(
            dict(
                checked_scalars=sum(r["scalars"] for r in rows),
                max_abs=max(r["max_abs"] for r in rows),
                max_reference_abs=max(r["velocity_max_abs"] for r in rows),
                returns=len(rows) * 307200,
            ),
            allow_nan=False,
        )
    )


if __name__ == "__main__":
    main()
