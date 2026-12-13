"""Run, compare and score native FMCW-Sim measurements. See docs/RESEARCH_KIT.md."""
import argparse
import hashlib
from itertools import product
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

from estimate import estimate
from evaluate import observation_scores, pose_scores
from native_io import IMU, POSE, export_path, rows


def save(path, value):
    path.write_text(json.dumps(value, allow_nan=False, indent=2) + "\n", encoding="utf-8")


def digest(path):
    hasher = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            hasher.update(block)
    return hasher.hexdigest()


def run(source, output, *, tof_icp=False, ablation=False, export=True, lag=1):
    config = json.loads((source / "config.json").read_text(encoding="utf-8"))
    n, period = config["frames"], config["frame_period"]
    if config["sign"] != 1:
        raise ValueError("reference estimator requires receding-positive Doppler")
    if not isinstance(n, int) or n < 1 or not np.isfinite(period) or period <= 0 or lag < 1:
        raise ValueError("invalid frame count, period or lag")
    output.mkdir(parents=True, exist_ok=False)
    modes = ["irls"] + (["ols"] if ablation else []) + (["tof"] if tof_icp else [])
    # This boundary passes only the observation path and nominal scan cadence.
    # The standalone estimate.py also works in a directory without references.
    runs = {}
    for mode in modes:
        data = source / ("tof.csv" if mode == "tof" else "obs.csv")
        runs[mode] = estimate(data, output / mode, n, period, mode)

    ref = rows(source / "poses.csv", POSE)
    if (len(ref) != n or not np.array_equal(ref[:, 0], np.arange(n))
            or not np.allclose(ref[:, 1], np.arange(n) * period, rtol=0, atol=1e-9)):
        raise ValueError("reference poses do not cover the nominal frame grid")
    imu = rows(source / "imu.csv", IMU)
    if np.any(np.diff(imu[:, 0]) <= 0):
        raise ValueError("IMU times are not strictly increasing")
    export_path(output / "reference", ref)
    trajectory = None
    for mode, status in runs.items():
        status["scores"] = None
        if not status["failures"]:
            est = rows(output / mode / "estimate.csv", POSE)
            # The diagnostic map reconstructs points using a fixed
            # orientation. It does not apply to an imported or slalom path.
            if mode == "irls" and config.get("trajectory", "straight") == "straight":
                trajectory = est
            status["scores"] = pose_scores(ref, est, lag)
            export_path(output / mode / "estimate", est)
    predictions = None if runs["irls"]["failures"] else output / "irls" / "predictions.csv"
    observations = observation_scores(source, n, output / "clouds" if export else None,
                                      predictions, trajectory, config.get("p_BL"))
    if config.get("trajectory", "straight") != "straight":
        observations["map_exclusion"] = "fixed-orientation diagnostic is invalid on rotating paths"
        for status in runs.values():
            status["scope"] = "translation-only baseline; rotation is not estimated"
    inputs = ["config.json", "obs.csv", "tof.csv", "truth.csv", "imu.csv", "poses.csv"]
    inputs += [name for name in ("actors.csv", "rays.csv", "trajectory.csv") if (source / name).is_file()]
    result = {"version": "native-eval-v1", "config": config,
              "inputs_sha256": {name: digest(source / name) for name in inputs},
              "python": sys.version.split()[0], "numpy": np.__version__,
              "imu_samples": len(imu), "observations": observations, "algorithms": runs}
    if tof_icp:
        import scipy
        result["scipy"] = scipy.__version__
    save(output / "report.json", result)
    return result


def sweep(args):
    """Run a single ideal control and each requested noisy configuration per seed."""
    if (args.frames < 1 or args.lag < 1 or any(s < 0 for s in args.seeds)
            or any(not np.isfinite(s) or s < 0 for s in args.sigmas)
            or not np.isfinite(args.sync).all() or args.threads < 1
            or not 0 <= args.dropout <= 1 or not -1 <= args.correlation <= 1
            or not np.isfinite(args.range_sigma) or args.range_sigma < 0):
        raise ValueError("invalid sweep parameter")
    args.output.mkdir(parents=True, exist_ok=False)
    aggregate = []
    cases = product(args.scenes, args.seeds, args.sync, [None, *args.sigmas])
    for index, (scene, seed, sync, sigma) in enumerate(cases):
        case = args.output / f"case-{index:04d}"
        case.mkdir()
        argv = [str(args.executable.resolve()), "--out", str(case / "data"),
                "--scene", scene, "--seed", str(seed), "--frames", str(args.frames),
                "--level", str(int(sigma is not None)), "--threads", str(args.threads),
                "--sync", str(sync)]
        if sigma is not None:
            argv += ["--doppler-sigma", str(sigma), "--range-sigma", str(args.range_sigma),
                     "--dropout", str(args.dropout), "--correlation", str(args.correlation)]
        save(case / "argv.json", argv)
        with (case / "native.log").open("wb") as log:
            subprocess.run(argv, check=True, stdout=log, stderr=subprocess.STDOUT)
        result = run(case / "data", case / "results", tof_icp=args.tof_icp,
                     ablation=True, export=False, lag=args.lag)
        aggregate.append({"case": case.name, "seed": seed, "scene": scene, "sync": sync,
                          "level": int(sigma is not None), "doppler_sigma": sigma,
                          "observations": result["observations"], "algorithms": result["algorithms"]})
        save(args.output / "summary.json", aggregate)
    return aggregate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    single = sub.add_parser("run", help="process an existing native dataset")
    single.add_argument("source", type=Path)
    single.add_argument("--ablation", action="store_true", help="also run unweighted OLS")
    single.add_argument("--no-clouds", action="store_true", help="skip cloud conversion")
    batch = sub.add_parser("sweep", help="generate new native datasets and compare algorithms")
    batch.add_argument("executable", type=Path)
    batch.add_argument("--scenes", choices=["street", "tunnel", "dynamic"], nargs="+", default=["street"])
    batch.add_argument("--frames", type=int, default=30)
    batch.add_argument("--threads", type=int, default=1)
    batch.add_argument("--seeds", type=int, nargs="+", default=[42])
    batch.add_argument("--sigmas", type=float, nargs="+", default=[0.05, 0.2])
    batch.add_argument("--sync", type=float, nargs="+", default=[0.0],
                       help="LiDAR clock offsets to test, in seconds")
    batch.add_argument("--range-sigma", type=float, default=0.02)
    batch.add_argument("--dropout", type=float, default=0.01)
    batch.add_argument("--correlation", type=float, default=0.25)
    for command in (single, batch):
        command.add_argument("output", type=Path)
        command.add_argument("--tof-icp", action="store_true", help="also run range-only ICP (SciPy)")
    score = sub.add_parser("score", help="score a custom fixed-grid estimate")
    score.add_argument("reference", type=Path)
    score.add_argument("estimate", type=Path)
    for command in (single, batch, score):
        command.add_argument("--lag", type=int, default=1, help="RPE interval in frames")
    args = parser.parse_args()
    if args.action == "score":
        result = pose_scores(rows(args.reference, POSE), rows(args.estimate, POSE), args.lag)
        print(json.dumps(result, allow_nan=False, indent=2))
        return 0
    if args.action == "run":
        result = run(args.source, args.output, tof_icp=args.tof_icp, ablation=args.ablation,
                     export=not args.no_clouds, lag=args.lag)
        print(json.dumps(result, allow_nan=False, indent=2))
        cases = [result]
    else:
        cases = sweep(args)
        print(f"{len(cases)} cases written to {args.output / 'summary.json'}")
    return 2 if any(m["failures"] for c in cases for m in c["algorithms"].values()) else 0


if __name__ == "__main__":
    raise SystemExit(main())
