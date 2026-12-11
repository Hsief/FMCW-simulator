"""Shared validation for HTTP streaming and offline exported datasets (stdlib only)."""

import math
import re
from typing import Any, Dict

POINT_FIELDS = ["x", "y", "z", "intensity", "doppler", "ring", "timestampNs",
                "rangeStd", "dopplerStd", "timestamp", "timeOffset", "range", "sensorId"]
MAX_POINTS = 400_000
MAX_IMU = 100_000


def number(value: Any, label: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{label} must be a finite number")
    return value


def timestamp_ns(value: Any, label: str) -> str:
    if not isinstance(value, (str, int)) or isinstance(value, bool) or not re.fullmatch(r"-?\d+", str(value)):
        raise ValueError(f"{label} must be an integer nanosecond string")
    integer = int(value)
    if not -(1 << 63) <= integer < (1 << 63):
        raise ValueError(f"{label} exceeds signed int64")
    return str(integer)


def vector(value: Any, label: str) -> Dict[str, float]:
    if not isinstance(value, dict):
        raise ValueError(f"{label} must be an xyz object")
    return {key: number(value.get(key), f"{label}.{key}") for key in ("x", "y", "z")}


def validate_pose(value: Any) -> Dict[str, Any]:
    if not isinstance(value, dict) or not isinstance(value.get("quaternion"), dict):
        raise ValueError("Worker must return position and quaternion objects")
    position = vector(value.get("position"), "pose.position")
    quaternion = {k: number(value["quaternion"].get(k), f"quaternion.{k}") for k in ("x", "y", "z", "w")}
    norm = math.sqrt(sum(v * v for v in quaternion.values()))
    if abs(norm - 1) > 1e-3:
        raise ValueError(f"Quaternion norm must be 1 (got {norm})")
    return {"position": position, "quaternion": {k: v / norm for k, v in quaternion.items()}}


def clean_calibration(value: Any) -> Dict[str, Any]:
    if not isinstance(value, dict):
        raise ValueError("Calibration must be an object")
    result: Dict[str, Any] = {}
    if "extrinsicLidarInImu" in value:
        result["extrinsicLidarInImu"] = validate_pose(value["extrinsicLidarInImu"])
    for field in ("nominalTimeOffsetSec", "scanPeriodSec", "gravity"):
        if field in value:
            result[field] = number(value[field], f"calibration.{field}")
    if "scanPeriodSec" in result and result["scanPeriodSec"] <= 0:
        raise ValueError("scanPeriodSec must be positive")
    if "dopplerSignConvention" in value:
        if value["dopplerSignConvention"] not in ("approaching_negative", "approaching_positive"):
            raise ValueError("Unknown Doppler sign convention")
        result["dopplerSignConvention"] = value["dopplerSignConvention"]
    return result


def clean_frame(req: Any, calibration: Dict[str, Any]) -> Dict[str, Any]:
    """Whitelist measurements. Reference trajectories, object labels and truth never reach workers."""
    if not isinstance(req, dict):
        raise ValueError("Frame must be a JSON object")
    index = req.get("frameIndex")
    if isinstance(index, bool) or not isinstance(index, int) or not 0 <= index <= 0xffffffff:
        raise ValueError("frameIndex must be uint32")
    stamp = number(req.get("timestamp"), "timestamp")
    dt = number(req.get("dt"), "dt")
    if dt < 0:
        raise ValueError("dt cannot be negative")
    pts = req.get("points")
    imu = req.get("imuSamples", [])
    if not isinstance(pts, list) or len(pts) > MAX_POINTS:
        raise ValueError(f"points must be an array of at most {MAX_POINTS} measurements")
    if not isinstance(imu, list) or len(imu) > MAX_IMU:
        raise ValueError(f"imuSamples must be an array of at most {MAX_IMU} samples")
    point_rows = []
    for i, point in enumerate(pts):
        if not isinstance(point, dict):
            raise ValueError(f"points[{i}] must be a named-field measurement object")
        xyz = vector(point, f"points[{i}]")
        ring = point.get("ring", 0)
        if isinstance(ring, bool) or not isinstance(ring, int) or not 0 <= ring <= 0xffffffff:
            raise ValueError(f"points[{i}].ring must be uint32")
        ts = number(point.get("timestamp"), f"points[{i}].timestamp")
        ns = timestamp_ns(point.get("timestampNs", str(round(ts * 1e9))), f"points[{i}].timestampNs")
        range_std = point.get("rangeStd")
        doppler_std = point.get("dopplerStd")
        for name, std in (("rangeStd", range_std), ("dopplerStd", doppler_std)):
            if std is not None and number(std, name) < 0:
                raise ValueError(f"{name} cannot be negative")
        sensor_id = point.get("sensorId", "fmcw_main")
        if sensor_id not in ("fmcw_main", "tof_aux"):
            raise ValueError("Unknown LiDAR sensorId")
        point_rows.append([
            xyz["x"], xyz["y"], xyz["z"], number(point.get("intensity"), "intensity"),
            number(point.get("doppler"), "doppler"), ring, ns, range_std, doppler_std, ts,
            number(point.get("timeOffset", ts - stamp), "timeOffset"),
            number(point.get("range", math.sqrt(sum(v * v for v in xyz.values()))), "range"), sensor_id,
        ])
    imu_rows = []
    for i, sample in enumerate(imu):
        if not isinstance(sample, dict):
            raise ValueError(f"imuSamples[{i}] must be an object")
        ts = number(sample.get("timestamp"), f"imuSamples[{i}].timestamp")
        sensor_id = sample.get("sensorId", "imu_main")
        if sensor_id not in ("imu_main", "imu_aux"):
            raise ValueError("Unknown IMU sensorId")
        imu_rows.append({"timestamp": ts,
                         "timestampNs": timestamp_ns(sample.get("timestampNs", str(round(ts * 1e9))), "IMU timestampNs"),
                         "accel": vector(sample.get("accel"), "IMU accel"),
                         "gyro": vector(sample.get("gyro"), "IMU gyro"), "sensorId": sensor_id})
    return {"cmd": "frame", "protocolVersion": 2, "frameIndex": index,
            "timestamp": stamp, "dt": dt, "points": point_rows, "pointFields": POINT_FIELDS,
            "imuSamples": imu_rows, "calibration": clean_calibration(calibration)}


def clean_worker_response(response: Any) -> Dict[str, Any]:
    if not isinstance(response, dict) or response.get("ok") is not True:
        raise ValueError(f"External algorithm failed: {response.get('error', 'invalid response') if isinstance(response, dict) else 'invalid response'}")
    result = {"pose": validate_pose(response.get("pose"))}
    if response.get("velocityBody") is not None:
        result["velocityBody"] = vector(response["velocityBody"], "velocityBody")
    if response.get("inlierRatio") is not None:
        ratio = number(response["inlierRatio"], "inlierRatio")
        if not 0 <= ratio <= 1:
            raise ValueError("inlierRatio must be in [0,1]")
        result["inlierRatio"] = ratio
    return result
