#!/usr/bin/env python3
"""Run both genuine upstream workers on deterministic moving-sensor observations.

This is an integration test, not a paper benchmark. Ground truth is used only
by assertions after each estimator exits. Mutating archived reference poses
and point labels must leave the estimated trajectories unchanged.
"""

import argparse
import copy
import json
import os
from pathlib import Path
import subprocess
import sys

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np

from integrations.map_io import file_sha256


def fixture():
    rng = np.random.default_rng(735)
    points = []
    for axis, value in ((0, 8.0), (1, -4.0), (1, 4.0), (2, -2.0), (2, 2.0)):
        panel = rng.uniform([2.0, -4.0, -2.0], [10.0, 4.0, 2.0], size=(180, 3))
        panel[:, axis] = value
        points.append(panel)
    world = np.vstack(points)
    velocity = np.array([0.45, 0.12, 0.04])
    frames = []
    for index in range(8):
        stamp = index * 0.1
        xyz = world - stamp * velocity
        ranges = np.linalg.norm(xyz, axis=1)
        doppler = -(xyz / ranges[:, None]) @ velocity
        rows = []
        for ray, (point, radius, radial) in enumerate(zip(xyz, ranges, doppler)):
            rows.append({"x": float(point[0]), "y": float(point[1]), "z": float(point[2]),
                         "range": float(radius), "doppler": float(radial), "intensity": 1.0,
                         "timestamp": stamp, "timestampNs": str(round(stamp * 1e9)),
                         "timeOffset": 0.0, "ring": ray % 24, "rangeStd": 0.0,
                         "dopplerStd": 0.0, "sensorId": "fmcw_main",
                         "objectId": "REFERENCE_LABEL_MUST_NOT_REACH_ESTIMATOR", "isDynamic": False})
        frames.append({"frameIndex": index, "timestamp": stamp, "points": rows,
                       "pointCount": len(rows), "imuSamples": [],
                       "referencePose": {"position": dict(zip(("x", "y", "z"), (stamp * velocity).tolist())),
                                         "quaternion": {"x": 0, "y": 0, "z": 0, "w": 1}}})
    archive = {"format": "fmcw-sim-dataset", "schemaVersion": 2,
               "coordinateFrame": "ROS REP-103: FLU sensor coordinates",
               "metadata": {"frameCount": len(frames), "totalPoints": len(frames) * len(world),
                            "integrity": {"hasDoppler": True},
                            "calibration": {"scanPeriodSec": 0.1, "dopplerSignConvention": "approaching_negative",
                                            "extrinsicLidarInImu": {"position": {"x": 0, "y": 0, "z": 0},
                                                                   "quaternion": {"x": 0, "y": 0, "z": 0, "w": 1}}}},
               "frames": frames}
    return archive, velocity


def run_worker(repo, root, name, source, variant):
    folder = root / name / variant
    folder.mkdir(parents=True)
    map_path = folder / "map.ply"
    manifest = folder / "map.ply.run.json"
    parameters = {"output_map": str(map_path), "output_manifest": str(manifest),
                  "map_voxel_size": 0.15, "sensor_id": "fmcw_main", "config": {}}
    params_path = folder / "parameters.json"
    params_path.write_text(json.dumps(parameters, indent=2) + "\n")
    trajectory = folder / "estimated.tum"
    command = [sys.executable, str(repo / "bridge/run_dataset.py"), "--input", str(source),
               "--output", str(trajectory), "--exec-dir", str(repo),
               "--command", f"python3 integrations/fmcw_adapter.py --algorithm {name}",
               "--params", str(params_path), "--artifact", str(map_path), "--artifact", str(manifest)]
    with (folder / "runner.log").open("w") as log:
        subprocess.run(command, cwd=repo, stdout=log, stderr=subprocess.STDOUT, check=True, timeout=180)
    report = json.loads(manifest.read_text())
    poses = np.loadtxt(trajectory, comments="#", ndmin=2)
    if poses.shape != (8, 8) or not np.isfinite(poses).all():
        raise AssertionError(f"{name}: missing or nonfinite real trajectory")
    displacement = float(np.linalg.norm(poses[-1, 1:4] - poses[0, 1:4]))
    if displacement < 0.1:
        raise AssertionError(f"{name}: estimated sensor did not move")
    if report["mapVertices"] < 100 or map_path.stat().st_size < 2000:
        raise AssertionError(f"{name}: estimated PLY map was not produced")
    if report["referenceDataProvided"] is not False or len(report["pairs"]) != 7:
        raise AssertionError(f"{name}: invalid provenance or pair count")
    return poses, {"upstream": report["upstream"], "frames": report["frames"],
                   "pairs": len(report["pairs"]), "displacementM": displacement,
                   "mapVertices": report["mapVertices"], "mapBytes": map_path.stat().st_size,
                   "mapSha256": file_sha256(map_path),
                   "convergedPairs": sum(p["converged"] for p in report["pairs"]),
                   "trajectory": str(trajectory), "map": str(map_path)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    args = parser.parse_args()
    root = args.output_dir.resolve()
    if root.exists() and any(root.iterdir()):
        parser.error("Choose a new or empty output directory")
    root.mkdir(parents=True, exist_ok=True)
    repo = Path(__file__).resolve().parents[1]
    data, velocity = fixture()
    source = root / "observations.fmcw4d.json"
    source.write_text(json.dumps(data, allow_nan=False))
    poisoned = copy.deepcopy(data)
    for frame in poisoned["frames"]:
        frame["referencePose"]["position"] = {"x": 1e8, "y": -1e8, "z": 999999}
        frame["truth"] = {"pose": frame["referencePose"], "velocityWorld": {"x": 1e6, "y": 0, "z": 0}}
        for point in frame["points"]:
            point["objectId"] = "POISONED_LABEL"
            point["isDynamic"] = True
    second = root / "poisoned-reference.fmcw4d.json"
    second.write_text(json.dumps(poisoned, allow_nan=False))
    results = {}
    for name in ("doppler_icp", "dynamic_icp"):
        poses, report = run_worker(repo, root, name, source, "original")
        repeated, other = run_worker(repo, root, name, second, "poisoned")
        delta = float(np.max(np.abs(poses - repeated)))
        if delta > 1e-9 or report["mapSha256"] != other["mapSha256"]:
            raise AssertionError(f"{name}: archived reference/labels changed estimates or map")
        expected = poses[:, 0, None] * velocity
        error = float(np.sqrt(np.mean(np.sum((poses[:, 1:4] - expected) ** 2, axis=1))))
        if error > 0.03:
            raise AssertionError(f"{name}: simple translation convention check failed: {error} m")
        report.update(referenceMutationMaxDelta=delta, mapUnchangedUnderReferenceMutation=True,
                      syntheticTranslationRmseM=error)
        results[name] = report
        print(f"{name}: {report['frames']} real upstream frames, {report['mapVertices']} map vertices, "
              f"{report['displacementM']:.6f} m motion; reference mutation delta {delta:g}", flush=True)
    summary = {"schema": "fmcw-upstream-smoke/1", "status": "passed",
               "scope": "Deterministic software integration and coordinate-convention test, not a research benchmark",
               "inputFrames": 8, "inputPointsPerFrame": 900, "methods": results}
    (root / "summary.json").write_text(json.dumps(summary, indent=2, allow_nan=False) + "\n")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
