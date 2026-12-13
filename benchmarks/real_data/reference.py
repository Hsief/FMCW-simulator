"""Re-read provider binaries and reconstruct the Doppler reference independently.

The input caches are private outputs of research/realio.py. This audit stores
only sequence-level aggregates. The independent path uses explicit elementary
rotations, bracketing interpolation and raw 40-byte records.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np

if __package__:
    from .replay import load_reference, p0, require
else:
    from replay import load_reference, p0, require


SAMPLES, SCANS, CONTEXT, SEED = 1024, 300, 5, 20261213


def sensor_velocity(x):
    # R_WB^T v_W applied as Rx(roll), Ry(pitch), then Rz(heading).
    c, s = np.cos(x[:, 7:10]).T, np.sin(x[:, 7:10]).T
    vx, vy, vz = x[:, 4:7].T
    y, z = c[0] * vy - s[0] * vz, s[0] * vy + c[0] * vz
    a, b = c[1] * vx + s[1] * z, c[1] * z - s[1] * vx
    return np.column_stack([c[2] * a - s[2] * y, s[2] * a + c[2] * y, b])


def bracket(x, v, q):
    require(np.all(np.diff(x) > 0) and q.min() >= x[0] and q.max() <= x[-1],
            "bad clock or extrapolation")
    i = np.searchsorted(x, q).clip(1, len(x) - 1)
    alpha = ((q - x[i-1]) / (x[i] - x[i-1]))[:, None]
    return (1. - alpha) * v[i - 1] + alpha * v[i]


def maxerr(actual, expected, limit=1e-11):
    peak = float(np.max(np.abs(actual - expected)))
    require(peak <= limit, f"max difference {peak} exceeds {limit}")
    return peak


def csv_table(path):
    return np.loadtxt(path, delimiter=",", skiprows=1, usecols=range(13), encoding="utf-8-sig")


def reference(root, stamps, digest):
    ap, cal = root / "applanix", root / "calib"
    sources = [ap / "gps_post_process.csv", ap / "aeva_poses.csv",
               cal / "T_applanix_lidar.txt", cal / "T_aeva_lidar.txt"]
    require({p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sources} == digest,
            "reference or calibration file changed")
    g, a = (csv_table(path) for path in sources[:2])
    t_bv, t_lv = (np.loadtxt(path) for path in sources[2:])
    # Solve T_BL T_LV = T_BV using their transposes. No new lever for aeva_poses.
    t_bl = np.linalg.solve(t_lv.T, t_bv.T).T
    require(np.array_equal(a[:, 0], stamps), "scan clock changed")
    x, y, z = t_bl[:3, 3]
    wz, wy, wx = g[:, 10:13].T
    arm = np.column_stack([wy*z - wz*y, wz*x - wx*z, wx*y - wy*x])
    rate = g[:, 10:13][:, ::-1] @ t_bl[:3, :3]
    motion = np.column_stack([sensor_velocity(g) @ t_bl[:3, :3], arm @ t_bl[:3, :3], rate])
    clock = g[:, 0] - stamps[0] * 1e-6
    rel = (stamps - stamps[0]) * 1e-6
    require((abs(np.diff(clock) - .005) < .001).all() and
            (abs(np.diff(rel) - .1) < .002).all(), "missing time support")
    at_scan = bracket(clock, motion, rel)
    delta = at_scan[:, :3] + at_scan[:, 3:6] - sensor_velocity(a)
    max_axis = np.sqrt((delta**2).mean(axis=0)).max()
    require(max_axis < .1, "inconsistent optical velocity")
    return clock, motion, t_bl[:3, 3], max_axis


def raw_check(paths, first, data, manifest):
    files = hashlib.sha256()
    raw_count = 0
    source = {k: data[k].reshape(SCANS, SAMPLES) for k in
              ("point", "x", "y", "z", "measured", "intensity", "quality", "reflectivity", "dt")}
    for j in range(-CONTEXT, SCANS + CONTEXT):
        f = paths[first + j]
        payload = f.read_bytes()
        files.update(f.name.encode("utf8") + hashlib.sha256(payload).digest())
        if not 0 <= j < SCANS:
            continue
        raw = np.frombuffer(payload, dtype="<f4").reshape(-1, 10)
        raw_count += len(raw)
        rng = np.random.default_rng([SEED, int(f.stem)])
        indices = np.sort(rng.choice(len(raw), size=SAMPLES, replace=False))
        require(np.array_equal(indices, source["point"][j]), "point selection changed")
        for col, key in enumerate(("x", "y", "z", "measured", "intensity", "quality", "reflectivity")):
            require(np.array_equal(raw[indices, col], source[key][j]), key + " changed")
        require(np.array_equal(raw[indices, 7].astype(float) * 1e-9, source["dt"][j]),
                "per-point offset mismatch")
    require(files.hexdigest() == manifest, "raw scan bytes changed")
    return raw_count


def window(root, cache, name, fraction, manifest, occupied):
    header = json.loads((cache / (name + ".json")).read_text(encoding="utf8"))
    paths = sorted((root / "aeva").glob("*.bin"))
    stamps = np.array([int(p.stem) for p in paths])
    i = int(len(paths) * fraction)
    require(header["sequence"] == name and header["first"] == i and
            header["scan_manifest_sha256"] == manifest and header["seed"] == SEED and
            header["context_scans"] == CONTEXT and header["start_fraction"] == fraction,
            "wrong window or manifest")
    start, stop = stamps[i - CONTEXT], stamps[i + SCANS + CONTEXT]
    require(all(stop <= a or start >= b for a, b in occupied), "overlapping UTC time windows")
    occupied.append((start, stop))
    if name in p0.OLD:
        old = p0.OLD[name]
        require(old == int(len(paths) * .3) and abs(i - old) >= SCANS + 2*CONTEXT,
                "prior sample window overlaps")
    clock, motion, lever, rms = reference(root, stamps, header["reference_files_sha256"])
    maxerr(lever, header["lever_arm_applanix_m"])
    maxerr(rms, max(header["optical_velocity_check_xyz_rms_mps"]))
    with np.load(cache / (name + ".npz"), allow_pickle=False) as data:
        frames = np.repeat(np.arange(i, i + SCANS), SAMPLES)
        require(np.array_equal(data["frame"], frames) and data["valid"].all() and
                data["ref_valid"].all(), "unexpected sampling or validity mask")
        count = raw_check(paths, i, data, manifest)
        require(count == header["raw_returns_in_window"], "wrong raw count")
        pulse = (stamps[frames] - stamps[0]) * 1e-6
        t = pulse + data["dt"]
        require(np.array_equal(t, data["t"]), "timestamp discrepancy")
        q = bracket(clock, motion, t)
        v = q[:, :3] + q[:, 3:6]
        dv = maxerr(v, np.column_stack([data["v"+k] for k in "xyz"]))
        speed = np.linalg.norm(v, axis=1)
        maxerr(speed, data["speed"])
        maxerr(np.linalg.norm(q[:, 6:], axis=1), data["omega"])
        pos = np.column_stack([data[k] for k in "xyz"]).astype(float)
        u = pos / np.linalg.norm(pos, axis=1)[:, None]
        expected = -(u*v).sum(axis=1)
        d = data["measured"]
        dd = maxerr(expected, data["ideal"])
        maxerr(d - expected, data["residual"])
        maxerr(-(u*q[:, :3]).sum(axis=1), data["ideal_no_lever"])
        start_pose = bracket(clock, motion, pulse)
        maxerr(-(u*(start_pose[:, :3]+start_pose[:, 3:6])).sum(axis=1), data["ideal_at_start"])
        # Diagnostic on all usable returns. This sign check does not select points for scoring.
        sign = float(np.median(abs(d - expected)))
        flipped = float(np.median(abs(-d - expected)))
        return dict(sequence=name, start_fraction=fraction, first=i, last=i+SCANS-1,
                    sampled=len(t), manifest=manifest, largest_10Hz_axis_rms_mps=rms,
                    max_v_component_diff_mps=dv, max_ideal_diff_mps=dd,
                    median_abs_residual_mps=sign, median_abs_sign_reversed_mps=flipped,
                    median_speed_mps=float(np.median(speed)))


def run(dec4, dec10, dev, original, matched, output):
    rows, occupied = [], []
    for folder, frac, info in [(dev, .30, p0.matched.TRAINING)] + [
            (folder, f, {r["sequence"]: r["sha256"] for r in load_reference(k)["windows"]})
            for folder, f, k in [(original, .70, "original"), (matched, .05, "matched")]]:
        for name, digest in info.items():
            root = (dec4 if "12-04" in name else dec10) / name
            rows.append(window(root, folder, name, frac, digest, occupied))
            print(name, frac, "verified raw bytes, clocks, sign convention and reference", flush=True)
    require(len(rows) == len({r["manifest"] for r in rows}) == 18, "repeated window")
    with output.open("x", encoding="utf8", newline="") as stream:
        writer = csv.DictWriter(stream, list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("dec4", "dec10", "dev", "original", "matched", "output"):
        parser.add_argument(key, type=Path)
    run(**vars(parser.parse_args()))
