#!/usr/bin/env python3
"""NDJSON workers for real Open3D DICP and author Dynamic-ICP implementations.

Run with the existing bridge/run_dataset.py or the local HTTP bridge. Algorithm
logs are sent to stderr. Only measurements and nominal calibration are used.
FMCW-LIO is exposed separately through run_fmcw_lio.py because ROS/IMU processing
requires a sequence and look-ahead, not the synchronous one-frame bridge model.
"""

import argparse
from datetime import datetime, timezone
from importlib import metadata
import json
import os
from pathlib import Path
import sys
import time

# Set before importing BLAS/OpenMP libraries. Users can explicitly choose a
# different thread count in the environment; it is recorded in the manifest.
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np
from scipy.spatial.transform import Rotation

from bridge.protocol import POINT_FIELDS, clean_calibration, number
from integrations.backends import backend_output_to_stderr, create_backend, positive
from integrations.map_io import EstimatedMap, artifact, validate_transform


def package_versions():
    result = {"python": sys.version.split()[0]}
    for name in ("numpy", "scipy", "open3d", "dynamic-icp", "hdbscan", "scikit-learn"):
        try:
            result[name] = metadata.version(name)
        except metadata.PackageNotFoundError:
            pass
    return result


def pose_json(transform):
    transform = validate_transform(transform)
    q = Rotation.from_matrix(transform[:3, :3]).as_quat()
    return {"position": dict(zip(("x", "y", "z"), transform[:3, 3].tolist())),
            "quaternion": dict(zip(("x", "y", "z", "w"), q.tolist()))}


def nominal_body_rotation(calibration):
    pose = calibration.get("extrinsicLidarInImu")
    if pose is None:
        return np.eye(3)
    q = pose["quaternion"]
    return Rotation.from_quat([q[k] for k in ("x", "y", "z", "w")]).as_matrix()


class IntegrationSession:
    PARAMETERS = {"output_map", "output_manifest", "map_voxel_size", "sensor_id", "config"}

    def __init__(self, algorithm, calibration, parameters):
        if not isinstance(parameters, dict) or set(parameters) - self.PARAMETERS:
            raise ValueError(f"Expected integration parameters from {sorted(self.PARAMETERS)}")
        self.algorithm = algorithm
        self.calibration = clean_calibration(calibration)
        convention = self.calibration.get("dopplerSignConvention")
        if convention not in ("approaching_negative", "approaching_positive"):
            raise ValueError("Nominal calibration must declare the Doppler sign convention")
        self.sign = 1 if convention == "approaching_negative" else -1
        self.sensor_id = parameters.get("sensor_id", "fmcw_main")
        if self.sensor_id != "fmcw_main":
            raise ValueError("These FMCW algorithms require fmcw_main; ToF has no Doppler measurement")
        config = parameters.get("config", {})
        if not isinstance(config, dict):
            raise ValueError("config must be an object of upstream algorithm options")
        self.map = EstimatedMap(positive(parameters.get("map_voxel_size", 0.15), "map_voxel_size"))
        self.map_path = Path(parameters["output_map"]).resolve() if parameters.get("output_map") else None
        default_manifest = str(self.map_path) + ".run.json" if self.map_path else None
        manifest = parameters.get("output_manifest", default_manifest)
        self.manifest_path = Path(manifest).resolve() if manifest else None
        if self.map_path and self.map_path.suffix.lower() != ".ply":
            raise ValueError("output_map must name a .ply file")
        if self.manifest_path and self.manifest_path.suffix.lower() != ".json":
            raise ValueError("output_manifest must name a .json file")
        for path in (self.map_path, self.manifest_path):
            if path and path.exists():
                raise ValueError(f"Output already exists: {path}; choose a fresh run directory")
        with backend_output_to_stderr():
            self.backend = create_backend(algorithm, config)
        self.pose = np.eye(4)
        self.previous = None
        self.previous_transform = None
        self.previous_dt = None
        self.trajectory = []
        self.pairs = []
        self.failed = False
        self.finished = False
        self.started = datetime.now(timezone.utc).isoformat()
        self.rotation_lidar_to_body = nominal_body_rotation(self.calibration)
        self.total_points = 0
        self.used_points = 0

    def observation(self, message):
        if message.get("protocolVersion") != 2 or message.get("pointFields") != POINT_FIELDS:
            raise ValueError("Expected protocolVersion=2 and the explicit bridge pointFields schema")
        if clean_calibration(message.get("calibration", self.calibration)) != self.calibration:
            raise ValueError("Calibration cannot change within an estimator session")
        index = message.get("frameIndex")
        if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index <= 0xffffffff:
            raise ValueError("frameIndex must be uint32")
        stamp, dt = number(message.get("timestamp"), "timestamp"), number(message.get("dt"), "dt")
        if self.previous is None:
            if dt != 0:
                raise ValueError("The first observation must have dt=0")
        elif (index <= self.previous["frameIndex"] or stamp <= self.previous["timestamp"]
              or not np.isclose(dt, stamp - self.previous["timestamp"], atol=1e-8, rtol=1e-10)):
            raise ValueError("Frames must increase and dt must equal the actual timestamp interval")
        rows = message.get("points")
        if not isinstance(rows, list) or len(rows) > 400_000:
            raise ValueError("points must be an array with at most 400,000 rows")
        if any(not isinstance(row, list) or len(row) != len(POINT_FIELDS) for row in rows):
            raise ValueError("Point rows do not match the declared schema")
        selected = [row for row in rows if row[12] == self.sensor_id]
        if len(selected) < 6:
            raise ValueError("At least six actual FMCW measurements are required; no ToF/empty fallback")
        values = np.array([[row[k] for k in (0, 1, 2, 4, 10)] for row in selected], dtype=float)
        if not np.isfinite(values).all():
            raise ValueError("Nonfinite point, Doppler or acquisition time")
        xyz = values[:, :3]
        ranges = np.linalg.norm(xyz, axis=1)
        if np.any(ranges <= 1e-9):
            raise ValueError("A zero-length measured ray cannot supply Doppler direction")
        return {"frameIndex": index, "timestamp": stamp, "dt": dt, "xyz": xyz,
                "doppler": values[:, 3] * self.sign, "los": xyz / ranges[:, None],
                "time_offsets": values[:, 4], "total_points": len(rows)}

    def process(self, message):
        if self.finished or self.failed:
            raise RuntimeError("This session has finished or failed; start a new estimator")
        current = self.observation(message)
        before = time.perf_counter()
        diagnostics = {"status": "initialized", "note": "Identity fixes the estimated world gauge; it is not reference truth"}
        velocity_body = None
        if self.previous is not None:
            with backend_output_to_stderr():
                relative, diagnostics = self.backend.register(
                    self.previous, current, current["dt"], self.previous_transform, self.previous_dt)
            # Upstream transforms map previous-scan points into current-scan
            # coordinates. World optical poses therefore compose the inverse.
            self.pose = validate_transform(self.pose @ np.linalg.inv(relative))
            self.previous_transform, self.previous_dt = relative, current["dt"]
            velocity_lidar = -relative[:3, 3] / current["dt"]
            velocity_body = self.rotation_lidar_to_body @ velocity_lidar
            self.pairs.append({"sourceFrame": self.previous["frameIndex"], "targetFrame": current["frameIndex"],
                               "dt": current["dt"], "T_target_source": relative.tolist(), **diagnostics})
        self.map.add(current["xyz"], current["doppler"], self.pose, current["frameIndex"])
        pose = pose_json(self.pose)
        self.trajectory.append({"timestamp": current["timestamp"], "frameIndex": current["frameIndex"], "pose": pose})
        self.total_points += current["total_points"]
        self.used_points += len(current["xyz"])
        self.previous = current
        result = {"ok": True, "pose": pose, "runtimeMs": 1000 * (time.perf_counter() - before),
                  "diagnostics": diagnostics}
        if velocity_body is not None:
            result["velocityBody"] = dict(zip(("x", "y", "z"), velocity_body.tolist()))
            result["inlierRatio"] = diagnostics["fitness"]
        return result

    def finish(self):
        if self.finished:
            return {"ok": True, "artifacts": []}
        if self.failed:
            raise RuntimeError("Failed estimator session: no completed map is published")
        if len(self.trajectory) < 2:
            raise ValueError("At least two successfully processed frames are required to publish a map")
        artifacts = []
        if self.map_path:
            artifacts.append(self.map.write(self.map_path))
        manifest = {
            "schema": "fmcw-upstream-integration/1", "status": "completed", "algorithm": self.algorithm,
            "upstream": self.backend.provenance, "config": self.backend.config,
            "startedAt": self.started, "finishedAt": datetime.now(timezone.utc).isoformat(),
            "software": package_versions(), "ompThreads": os.environ.get("OMP_NUM_THREADS"),
            "calibration": self.calibration, "dopplerConventionUsed": "approaching_negative",
            "referenceDataProvided": False, "usesImu": False,
            "poseConvention": "T_world_lidar; initial estimated optical pose is identity",
            "initialization": "identity then prior estimated pair transform/velocity; never reference poses",
            "velocityDefinition": "interval-mean optical-centre velocity expressed in current nominal IMU/body axes; no lever-arm correction to body-origin velocity",
            "mapPolicy": "one original return per voxel from raw scans transformed by estimated optical poses; no static-map guarantee, loop closure or truth labels",
            "mapVoxelSizeM": self.map.voxel_size, "mapVertices": len(self.map.voxels),
            "frames": len(self.trajectory), "inputPoints": self.total_points,
            "usedFmcwPoints": self.used_points, "excludedOtherSensorPoints": self.total_points - self.used_points,
            "trajectory": self.trajectory, "pairs": self.pairs, "artifacts": artifacts,
        }
        if self.manifest_path:
            self.manifest_path.parent.mkdir(parents=True, exist_ok=True)
            temporary = self.manifest_path.with_name(self.manifest_path.name + ".partial")
            temporary.write_text(json.dumps(manifest, indent=2, allow_nan=False) + "\n")
            os.replace(temporary, self.manifest_path)
            artifacts.append(artifact(self.manifest_path))
        self.finished = True
        return {"ok": True, "artifacts": artifacts, "frames": len(self.trajectory),
                "mapVertices": len(self.map.voxels)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--algorithm", required=True, choices=("doppler_icp", "dynamic_icp", "fmcw_lio"))
    parser.add_argument("--check", action="store_true", help="Check real dependencies and print upstream provenance")
    args = parser.parse_args()
    if args.check:
        try:
            with backend_output_to_stderr():
                backend = create_backend(args.algorithm, {})
            print(json.dumps({"ok": True, "upstream": backend.provenance, "software": package_versions()}))
            return 0
        except Exception as error:
            print(json.dumps({"ok": False, "error": str(error)}))
            return 1
    session = None
    for line in sys.stdin:
        if not line.strip():
            continue
        cmd = None
        try:
            request = json.loads(line)
            if not isinstance(request, dict):
                raise ValueError("Expected one JSON object per line")
            cmd = request.get("cmd")
            if cmd == "init":
                if session is not None or request.get("protocolVersion") != 2:
                    raise ValueError("Initialize once with protocolVersion=2")
                session = IntegrationSession(args.algorithm, request.get("calibration", {}), request.get("parameters", {}))
                response = {"ok": True, "algorithm": args.algorithm, "upstream": session.backend.provenance,
                            "usesImu": False, "usesDoppler": True}
            elif cmd == "frame" and session is not None:
                response = session.process(request)
            elif cmd == "shutdown" and session is not None:
                response = session.finish()
            else:
                raise ValueError("Initialize the real estimator before frame/shutdown requests")
        except Exception as error:
            if session is not None:
                session.failed = True
            print(f"{args.algorithm}: {error}", file=sys.stderr, flush=True)
            response = {"ok": False, "error": str(error)}
        print(json.dumps(response, allow_nan=False), flush=True)
        if cmd == "shutdown":
            return 0 if response.get("ok") else 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
