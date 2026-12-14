"""Measurement-only reference adapters for the fixed-orientation road fixture."""
import argparse
import csv
import json
from pathlib import Path
from time import perf_counter

import numpy as np

from native_io import DETECTIONS, OBS, POSE, TOF, clouds


class Unobservable(ValueError):
    """Report a failed estimate explicitly instead of substituting a zero."""


def doppler_velocity(scan, robust=True):
    xyz = scan[:, 4:7]
    length = np.linalg.norm(xyz, axis=1)
    if len(xyz) < 3 or np.any(length <= 0):
        raise Unobservable("fewer than three valid lines of sight")
    u = xyz / length[:, None]
    # Receding is positive. No target labels, trajectory priors or IMU truth.
    b = -scan[:, 8]
    sw = np.ones(len(b))
    for _ in range(8 if robust else 1):
        v, _, rank, s = np.linalg.lstsq(sw[:, None]*u, sw*b, rcond=None)
        if rank < 3 or s[-1] < 1e-5*s[0]:
            raise Unobservable("rank-deficient or ill-conditioned beam geometry")
        residual = u @ v - b
        sw = 1 / np.hypot(1, residual / 0.18)
    return v, np.abs(residual) > 0.5


def icp_displacement(previous, current):
    """Register the current ToF scan into its predecessor by trimmed XYZ ICP."""
    from scipy.spatial import cKDTree
    if min(len(previous), len(current)) < 6:
        raise Unobservable("fewer than six points in a ToF pair")
    tree = cKDTree(previous)
    shift = np.zeros(3)
    for _ in range(30):
        dist, target = tree.query(current + shift)
        use = dist <= np.quantile(dist, 0.8)
        update = (previous[target[use]] - current[use]).mean(axis=0)
        if np.linalg.norm(update - shift) < 1e-6:
            return update
        shift = update
    raise Unobservable("ToF ICP did not converge within 30 iterations")


def estimate(observation_file, output, count, period, mode="irls"):
    if mode not in ("irls", "ols", "tof") or count < 1 or not np.isfinite(period) or period <= 0:
        raise ValueError("invalid estimation mode, frame count or period")
    output.mkdir(parents=True, exist_ok=False)
    start = perf_counter()
    velocities = np.empty((count, 3))
    failures = []
    if mode == "tof":
        if count < 2:
            raise ValueError("ToF registration requires two frames")
        previous = None
        for i, scan in enumerate(clouds(observation_file, TOF, count)):
            xyz = scan[:, 4:7]
            if previous is not None:
                try:
                    velocities[i-1] = icp_displacement(previous, xyz) / period
                except Unobservable as exc:
                    failures.append({"frame": i-1, "error": str(exc)})
            previous = xyz
        if not failures:
            velocities[-1] = velocities[-2]
    else:
        with (output / "predictions.csv").open("w", newline="", encoding="ascii") as stream:
            writer = csv.writer(stream)
            writer.writerow(DETECTIONS.split(","))
            for i, scan in enumerate(clouds(observation_file, OBS, count)):
                try:
                    velocities[i], dynamic = doppler_velocity(scan, robust=mode == "irls")
                    writer.writerows((i, int(ray), int(label))
                                     for ray, label in zip(scan[:, 1], dynamic, strict=True))
                except Unobservable as exc:
                    failures.append({"frame": i, "error": str(exc)})
    if not failures:
        poses = np.zeros((count, 12))
        poses[:, 0] = np.arange(count)
        poses[:, 1] = poses[:, 0] * period
        poses[1:, 2:5] = np.cumsum(velocities[:-1] * period, axis=0)
        poses[:, 8] = 1
        poses[:, 9:12] = velocities
        np.savetxt(output / "estimate.csv", poses, fmt="%.17g", delimiter=",",
                   header=POSE, comments="")
    report = {"mode": mode, "failures": failures, "frames": count,
              "elapsed_s_including_io": perf_counter() - start}
    (output / "status.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--frames", required=True, type=int)
    parser.add_argument("--period", required=True, type=float)
    parser.add_argument("--mode", choices=["irls", "ols", "tof"], default="irls")
    args = parser.parse_args()
    result = estimate(args.observations, args.output, args.frames, args.period, args.mode)
    print(json.dumps(result, indent=2))
    raise SystemExit(2 if result["failures"] else 0)
