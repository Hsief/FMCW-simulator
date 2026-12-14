#!/usr/bin/env python3
"""Observation adapters and postprocessing for unmodified IMRL/FMCW-LIO.

The native ROS estimator is run by the existing scripts/replay_lio.sh. This
module does not contain an odometry replacement. It also supports independent
postprocessing after the pinned ROS container has exited.
"""

import argparse
import csv
import hashlib
import heapq
import json
from pathlib import Path
import shutil
import subprocess
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "research"))
sys.path.insert(0, str(REPO / "bridge"))

import numpy as np
from scipy.spatial.transform import Rotation

from bridge.protocol import clean_calibration
from bridge.run_dataset import read_archive, measurement_frames
import fmcw_lio as wire_codec
from native_io import OBS, clouds
from integrations.backends import FMCW_LIO_COMMIT
from integrations.map_io import EstimatedMap, artifact, file_sha256, validate_transform

NS = 1_000_000_000


class Observations:
    """Read observation/calibration fields only; never read trajectory.csv/truth.csv."""

    def __init__(self, source, calibration_override=None):
        self.source = Path(source).resolve()
        self.native = self.source.is_dir()
        self.warnings = []
        if self.native:
            self.config = json.loads((self.source / "config.json").read_text())
            wire_codec.parameters(self.config)  # Validate native axes, units, sign and extrinsics.
            c = self.config
            q = Rotation.from_matrix(c["R_BL"]).as_quat().tolist()
            self.calibration = {
                "extrinsicLidarInImu": {"position": dict(zip(("x", "y", "z"), c["p_BL"])),
                                        "quaternion": dict(zip(("x", "y", "z", "w"), q))},
                "scanPeriodSec": c["frame_period"], "nominalTimeOffsetSec": 0,
                "dopplerSignConvention": "approaching_negative" if c["sign"] == 1 else "approaching_positive",
                "gravity": 9.80665,
            }
            self.frame_count = c["frames"]
            self.source_hashes = {name: file_sha256(self.source / name) for name in ("config.json", "obs.csv")}
        else:
            self.archive, metadata, self.warnings = read_archive(self.source)
            if metadata.get("integrity", {}).get("hasDoppler") is False:
                raise ValueError("FMCW-LIO Doppler mode requires real FMCW measurements")
            self.calibration = clean_calibration(metadata.get("calibration", {}))
            self.frame_count = len(self.archive["frames"])
            self.source_hashes = {self.source.name: file_sha256(self.source)}
        if calibration_override:
            if self.native:
                raise ValueError("Native input calibration is fixed by config.json; --calibration is for archives only")
            value = json.loads(Path(calibration_override).read_text())
            self.calibration = clean_calibration(value.get("calibration", value))
        self.calibration = clean_calibration(self.calibration)
        if "extrinsicLidarInImu" not in self.calibration or "scanPeriodSec" not in self.calibration:
            raise ValueError("FMCW-LIO requires nominal LiDAR-in-IMU extrinsics and scanPeriodSec; supply --calibration")
        if self.calibration.get("nominalTimeOffsetSec", 0) != 0:
            raise ValueError("Nonzero nominal clock offsets need an explicitly verified ROS synchronization convention")
        sign = self.calibration.get("dopplerSignConvention")
        if sign not in ("approaching_negative", "approaching_positive"):
            raise ValueError("Declare the nominal Doppler sign convention")
        self.sign = 1 if sign == "approaching_negative" else -1
        self.period = self.calibration["scanPeriodSec"]
        extrinsic = self.calibration["extrinsicLidarInImu"]
        self.T_body_lidar = np.eye(4)
        self.T_body_lidar[:3, :3] = Rotation.from_quat([
            extrinsic["quaternion"][k] for k in ("x", "y", "z", "w")]).as_matrix()
        self.T_body_lidar[:3, 3] = [extrinsic["position"][k] for k in ("x", "y", "z")]

    def frames(self):
        if self.native:
            for index, scan in enumerate(clouds(self.source / "obs.csv", OBS, self.frame_count)):
                stamp = index * self.config["frame_period"] + self.config["dt_sync"]
                yield {"index": index, "timestamp": stamp, "xyz": scan[:, 4:7],
                       "doppler": scan[:, 8] * self.sign, "offsets": scan[:, 3], "rings": scan[:, 2]}
        else:
            for frame in measurement_frames(self.archive, self.calibration):
                selected = [row for row in frame["points"] if row[12] == "fmcw_main"]
                if not selected:
                    raise ValueError(f"Frame {frame['frameIndex']} has no FMCW sensor returns")
                points = np.array([[row[k] for k in (0, 1, 2, 4, 10, 5)] for row in selected], dtype=float)
                yield {"index": frame["frameIndex"], "timestamp": frame["timestamp"], "xyz": points[:, :3],
                       "doppler": points[:, 3] * self.sign, "offsets": points[:, 4], "rings": points[:, 5]}


def scan_end(frame):
    if not len(frame["offsets"]):
        return frame["timestamp"]
    # The pinned Aeva parser converts int32 ns to float32 milliseconds.
    nanos = round(float(np.max(frame["offsets"])) * NS)
    return frame["timestamp"] + float(np.float32(nanos) * np.float32(1e-6)) * 1e-3


def prepare_archive(source, output, reserve_tail):
    """Reuse verified ROS1 wire codecs with archive timestamps and real IMU packets."""
    imu_by_ns = {}
    for frame in measurement_frames(source.archive, source.calibration):
        for sample in frame["imuSamples"]:
            if sample["sensorId"] != "imu_main":
                continue
            ns = int(sample["timestampNs"])
            row = [sample["timestamp"], *[sample["accel"][k] for k in ("x", "y", "z")],
                   *[sample["gyro"][k] for k in ("x", "y", "z")]]
            if ns in imu_by_ns and imu_by_ns[ns] != row:
                raise ValueError("Conflicting IMU measurements at the same timestamp")
            imu_by_ns[ns] = row
    if len(imu_by_ns) < 2:
        raise ValueError("Archive has no usable real IMU stream; do not synthesize IMU or poses")
    imu = sorted(imu_by_ns.items())
    first_frame = next(source.frames())
    origin = max(NS, NS - min(imu[0][0], round(first_frame["timestamp"] * NS)))
    final_imu_ns = origin + imu[-1][0]
    report = {"schema": "fmcwsim-ros1-wire-v1", "origin_ns": origin, "imu": len(imu),
              "input_frames": source.frame_count, "sent_frames": 0, "sent_points": 0,
              "reserved_tail": [], "referenceDataProvided": False,
              "topics": {wire_codec.LIDAR: "sensor_msgs/PointCloud2", wire_codec.INERTIAL: "sensor_msgs/Imu"}}

    def scans():
        for frame in source.frames():
            n = len(frame["xyz"])
            scan = np.column_stack((np.full(n, frame["index"]), np.arange(n), frame["rings"],
                                    frame["offsets"], frame["xyz"], np.linalg.norm(frame["xyz"], axis=1),
                                    frame["doppler"]))
            stamp = origin + round(frame["timestamp"] * NS)
            message, end = wire_codec.cloud_payload(frame["index"], stamp, scan, source.period, 1)
            if end >= final_imu_ns or report["reserved_tail"]:
                if not reserve_tail:
                    raise ValueError("FMCW-LIO needs real IMU after the last return; record more or explicitly use --reserve-tail")
                report["reserved_tail"].append({"frame": frame["index"], "points": n})
                continue
            report["sent_frames"] += 1
            report["sent_points"] += n
            yield stamp, wire_codec.LIDAR, message
        if not report["sent_frames"]:
            raise ValueError("No scan has a following real IMU sample")

    def inertial():
        for index, (ns, row) in enumerate(imu):
            stamp = origin + ns
            yield stamp, wire_codec.INERTIAL, wire_codec.imu_payload(index, stamp, row)

    output.mkdir(parents=True, exist_ok=False)
    digest = hashlib.sha256()
    with (output / "messages.bin").open("wb") as stream, (output / "index.csv").open("w", newline="") as index:
        writer = csv.writer(index)
        writer.writerow(["stamp_ns", "topic", "offset", "length"])
        for stamp, topic, message in heapq.merge(inertial(), scans(), key=lambda row: row[0]):
            writer.writerow([stamp, topic, stream.tell(), len(message)])
            stream.write(message)
            digest.update(message)
    report["messages_sha256"] = digest.hexdigest()
    c = {"schema": "fmcwsim-native-v1", "world": "ENU", "body": "FLU", "sensor": "FLU",
         "sign": 1, "R_BL": source.T_body_lidar[:3, :3].tolist(), "p_BL": source.T_body_lidar[:3, 3].tolist(),
         "dt_sync": 0, "frames": source.frame_count, "rate": 1 / source.period, "frame_period": source.period}
    parameters = wire_codec.parameters(c)
    parameters["imu_preprocess"]["gravity_scale"] = source.calibration.get("gravity", 9.80665)
    (output / "overlay.yaml").write_text(json.dumps(parameters, indent=2) + "\n")
    (output / "manifest.json").write_text(json.dumps(report, indent=2) + "\n")
    return report


def estimated_body_poses(path):
    data = np.loadtxt(path, comments="#", ndmin=2)
    if data.shape[1] != 8 or len(data) < 2 or not np.isfinite(data).all() or np.any(np.diff(data[:, 0]) <= 0):
        raise ValueError("Official estimated TUM must contain at least two increasing, finite 8-column poses")
    if np.any(np.abs(np.linalg.norm(data[:, 4:8], axis=1) - 1) > 1e-4):
        raise ValueError("Official estimated pose quaternion is not unit length")
    poses = np.repeat(np.eye(4)[None], len(data), axis=0)
    poses[:, :3, :3] = Rotation.from_quat(data[:, 4:8]).as_matrix()
    poses[:, :3, 3] = data[:, 1:4]
    return data[:, 0], poses


def postprocess(source, estimated_tum, output, map_voxel_size=0.15):
    estimated_tum, output = Path(estimated_tum).resolve(), Path(output).resolve()
    target_tum, target_map = output / "estimated.tum", output / "map.ply"
    for target in (target_tum, target_map, output / "run.json"):
        if target.exists() or target == estimated_tum:
            raise ValueError(f"Choose fresh output files; refusing to overwrite {target}")
    times, body = estimated_body_poses(estimated_tum)
    optical = body @ source.T_body_lidar
    output.mkdir(parents=True, exist_ok=True)
    rows = np.column_stack((times, optical[:, :3, 3], Rotation.from_matrix(optical[:, :3, :3]).as_quat()))
    mapping = EstimatedMap(map_voxel_size)
    matches, skipped = [], []
    used_poses = set()
    for frame in source.frames():
        if not len(frame["xyz"]):
            skipped.append({"frame": frame["index"], "reason": "empty observation"})
            continue
        end = scan_end(frame)
        candidate = int(np.argmin(np.abs(times - end)))
        # Upstream range filtering can remove the nominal last return. Accept a
        # pose only within this scan's acquisition interval; never use reference
        # poses to fill initialization gaps or unrelated estimated timestamps.
        tolerance = 2e-5
        if (candidate in used_poses or times[candidate] < frame["timestamp"] - tolerance
                or times[candidate] > end + tolerance):
            skipped.append({"frame": frame["index"], "reason": "no estimated pose in scan interval"})
            continue
        mapping.add(frame["xyz"], frame["doppler"], optical[candidate], frame["index"])
        used_poses.add(candidate)
        matches.append({"frame": frame["index"], "scanStart": frame["timestamp"], "scanEnd": end,
                        "estimatedTimestamp": float(times[candidate])})
    if len(matches) < 2:
        raise ValueError("Fewer than two scans match real estimated poses; check time origin, initialization and input sequence")
    map_artifact = mapping.write(target_map)
    np.savetxt(target_tum, rows, fmt="%.12f", header="Estimated T_world_lidar from official T_world_body and nominal T_body_lidar; no reference alignment")
    report = {
        "schema": "fmcw-lio-integration/1", "status": "completed",
        "upstream": {"repository": "https://github.com/IMRL/FMCW-LIO", "revision": FMCW_LIO_COMMIT,
                     "license": "MIT declared in package.xml and author source headers",
                     "execution": "official ROS1 estimator; this stage only converts estimated poses and accumulates observations"},
        "referenceDataProvided": False, "sourceObservationHashes": source.source_hashes,
        "estimatedBodyTum": artifact(estimated_tum), "calibration": source.calibration,
        "poseConvention": "T_world_lidar = T_world_body @ nominal T_body_lidar; original estimated world gauge retained",
        "mapPolicy": "raw scan accumulation at the matched estimated scan-end optical pose; no GT, loop closure or implicit deskew",
        "inputFrames": source.frame_count, "estimatedPoses": len(times), "mappedFrames": len(matches),
        "mapVertices": len(mapping.voxels), "mapVoxelSizeM": map_voxel_size,
        "matches": matches, "skippedFrames": skipped, "warnings": source.warnings,
        "artifacts": [artifact(target_tum), map_artifact],
    }
    (output / "run.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Native config/obs/imu directory or complete .fmcw4d.json archive")
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--upstream-dir", type=Path, help="Built, unmodified pinned FMCW-LIO source in a sourced ROS Noetic workspace")
    parser.add_argument("--calibration", type=Path, help="Explicit nominal calibration JSON; never a reference pose")
    parser.add_argument("--reserve-tail", action="store_true", help="Explicitly omit scans without a following real IMU sample")
    parser.add_argument("--prepare-only", action="store_true", help="Write verified wire layout, without claiming native execution")
    parser.add_argument("--postprocess-only", action="store_true", help="Convert real native output after ROS has exited")
    parser.add_argument("--estimated-tum", type=Path, help="Official body/IMU TUM for --postprocess-only; source time origin already restored")
    parser.add_argument("--map-voxel-size", type=float, default=0.15)
    args = parser.parse_args()
    try:
        if args.prepare_only and args.postprocess_only:
            raise ValueError("Choose one operation")
        source = Observations(args.input, args.calibration)
        output = args.output_dir.resolve()
        if args.postprocess_only:
            if not args.estimated_tum:
                raise ValueError("--postprocess-only requires --estimated-tum from the completed official estimator")
            report = postprocess(source, args.estimated_tum, output, args.map_voxel_size)
        else:
            wire = output / "wire"
            if source.native:
                report = wire_codec.export(source.source, wire, args.reserve_tail)
            else:
                report = prepare_archive(source, wire, args.reserve_tail)
            if args.prepare_only:
                print(json.dumps({"status": "prepared_not_run", "wire": str(wire), **report}, indent=2))
                return 0
            if not args.upstream_dir or not shutil.which("rosrun") or not shutil.which("rosbag"):
                raise RuntimeError(f"Observation wire bundle saved at {wire}. To run, source ROS Noetic and the built "
                                   "official workspace, and supply --upstream-dir. No estimator or map was simulated here.")
            revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=args.upstream_dir, text=True).strip()
            if revision != FMCW_LIO_COMMIT:
                raise ValueError(f"Expected official FMCW-LIO commit {FMCW_LIO_COMMIT}; got {revision}")
            subprocess.run(["bash", str(REPO / "scripts/replay_lio.sh"), str(args.upstream_dir.resolve()),
                            str(wire), "true"], check=True)
            report = postprocess(source, wire / "results/estimated.tum", output, args.map_voxel_size)
        print(json.dumps(report, indent=2, allow_nan=False))
        return 0
    except Exception as error:
        print(f"FMCW-LIO integration failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
