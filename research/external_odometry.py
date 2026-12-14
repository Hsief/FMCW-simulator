"""Observation-only external LiDAR odometry and post-run SE(3) scoring."""
import argparse
from importlib.metadata import version
import json
from pathlib import Path
from time import perf_counter

import numpy as np
from scipy.spatial.transform import Rotation

from evaluate import pose_scores
from kit import digest, save
from native_io import TOF, POSE, clouds, export_path, rotations, rows

METHODS = ("kiss", "gicp", "plane")
MIN_POINTS = 12
RANGE_M = 100.
VOXEL_M = .45


def rigid(matrix):
    m = np.asarray(matrix, dtype=float)
    if (m.shape != (4, 4) or not np.isfinite(m).all()
            or not np.allclose(m[3], [0, 0, 0, 1], rtol=0, atol=1e-10)
            or not np.allclose(m[:3, :3].T @ m[:3, :3], np.eye(3), rtol=0, atol=1e-7)
            or np.linalg.det(m[:3, :3]) < 0):
        raise ValueError("non-rigid transform")
    return m.copy()


def deskew_start(xyz, fraction, delta):
    """exp(f log(delta)) acting on a timestamped point, delta = inv(L_prev) @ L_now."""
    w = Rotation.from_matrix(delta[:3, :3]).as_rotvec()
    theta = np.linalg.norm(w)
    f = fraction[:, None]
    # With a fixed screw axis n, the displacement is f times the axial
    # translation plus the rotation of a point about the offset axis.
    if theta < 1e-7:
        # Small-angle branch avoids the ill-conditioned screw center at zero.
        return xyz + f * (delta[:3, 3] + np.cross(w, xyz)) + (
            .5*f*(f-1)*np.cross(w, delta[:3, 3]))
    axis = w / theta
    p = delta[:3, 3]
    axial = axis * (axis @ p)
    center = .5*(p-axial + np.cross(axis, p)/np.tan(theta/2))
    return Rotation.from_rotvec(f*w).apply(xyz-center) + center + f*axial


class Kiss:
    """Unmodified upstream KISS-ICP, with its scan-end deskew explicitly off."""
    def __init__(self):
        from kiss_icp.config import KISSConfig
        from kiss_icp.kiss_icp import KissICP

        config = KISSConfig()
        config.data.max_range = RANGE_M
        config.data.min_range = 0.
        config.data.deskew = False
        config.mapping.voxel_size = VOXEL_M
        config.registration.max_num_threads = 1
        self.pipeline = KissICP(config)
        self.info = {"library": "kiss-icp", "version": version("kiss-icp"),
                     "settings": config.model_dump(mode="json")}

    def register(self, xyz, offsets, _delta):
        _, source = self.pipeline.register_frame(xyz, offsets)
        if len(source) < MIN_POINTS:
            raise ValueError("too few KISS-ICP registration points")
        return self.pipeline.last_pose


class Open3D:
    """Native Open3D registration between successive frames with a velocity prior."""
    def __init__(self, method):
        import open3d as o3d

        self.o3d = o3d
        self.previous = None
        self.pose = np.eye(4)
        self.info = {"library": "open3d", "version": o3d.__version__, "method": method,
                     "gate_m": 1.5, "max_iteration": 30, "voxel_m": VOXEL_M, "normals_radius_m": 2.,
                     "normals_max_nn": 30}

    def register(self, xyz, _offsets, delta):
        g = self.o3d.geometry
        reg = self.o3d.pipelines.registration
        s = self.info
        current = g.PointCloud(self.o3d.utility.Vector3dVector(xyz)).voxel_down_sample(s["voxel_m"])
        if len(current.points) < MIN_POINTS:
            raise ValueError("too few Open3D registration points")
        current.estimate_normals(g.KDTreeSearchParamHybrid(
            radius=s["normals_radius_m"], max_nn=s["normals_max_nn"]))
        if self.previous is not None:
            options = reg.ICPConvergenceCriteria(max_iteration=s["max_iteration"])
            if s["method"] == "plane":
                result = reg.registration_icp(current, self.previous, s["gate_m"], delta,
                                              reg.TransformationEstimationPointToPlane(), options)
            else:
                result = reg.registration_generalized_icp(
                    current, self.previous, s["gate_m"], delta,
                    reg.TransformationEstimationForGeneralizedICP(), options)
            if len(result.correspondence_set) < MIN_POINTS:
                raise ValueError("insufficient registration correspondences")
            self.pose = self.pose @ result.transformation
        self.previous = current
        return self.pose


def estimate(tof_file, frames, period, backend, causal=True):
    """No reference, simulator configuration or calibration supplied to registration."""
    if type(frames) is not int or frames < 2 or not np.isfinite(period) or period <= 0:
        raise ValueError("need at least two scans with a positive period")
    poses, elapsed = [], []
    delta = np.eye(4)
    for i, scan in enumerate(clouds(tof_file, TOF, frames)):
        t0 = perf_counter()
        offsets = scan[:, 3]
        # The native export stores offsets as float32, so the last point
        # can round up to one period.
        if np.any((offsets < 0) | (offsets > max(period, float(np.float32(period))))):
            raise ValueError(f"frame {i}: invalid dt_scan")
        valid = (scan[:, 7] > 0) & (scan[:, 7] < RANGE_M)
        if valid.sum() < MIN_POINTS:
            raise ValueError(f"frame {i}: too few in-range measurements")
        offsets = offsets[valid]
        xyz = scan[valid, 4:7]
        if causal and i >= 2:
            xyz = deskew_start(xyz, offsets / period, delta)
        try:
            pose = rigid(backend.register(np.ascontiguousarray(xyz), offsets, delta))
        except (ValueError, RuntimeError, np.linalg.LinAlgError) as exc:
            raise ValueError(f"frame {i}: {exc}") from exc
        if poses:
            delta = np.linalg.inv(poses[-1]) @ pose
        poses.append(pose)
        elapsed.append(perf_counter()-t0)
    return np.stack(poses), np.array(elapsed)


def pose_table(transforms, period):
    n = len(transforms)
    out = np.empty((n, 12))
    out[:, 0] = np.arange(n)
    out[:, 1] = np.arange(n)*period
    out[:, 2:5] = transforms[:, :3, 3]
    out[:, 5:9] = Rotation.from_matrix(transforms[:, :3, :3]).as_quat()
    out[:, 9:] = np.gradient(out[:, 2:5], period, axis=0)
    return out


def in_first_body(ref):
    """Remove the reference origin and attitude only. No trajectory fit."""
    out = ref.copy()
    r = rotations(ref)
    out[:, 2:5] = (ref[:, 2:5] - ref[0, 2:5]) @ r[0]
    out[:, 5:9] = Rotation.from_matrix(r[0].T @ r).as_quat()
    out[:, 9:] = ref[:, 9:] @ r[0]
    return out


def body_trajectory(lidar, mount, period):
    # inv(T_WB0) T_WBi = T_BL inv(T_WL0) T_WLi inv(T_BL)
    m = rigid(mount)
    return pose_table(m @ np.linalg.inv(lidar[0]) @ lidar @ np.linalg.inv(m), period)


def run(source, output, methods=METHODS, lag=10, causal=True):
    if not methods or len(set(methods)) != len(methods) or not set(methods).issubset(METHODS):
        raise ValueError("choose distinct methods from kiss, gicp, plane")
    config = json.loads((source / "config.json").read_text(encoding="utf8"))
    n, dt = config["frames"], config["frame_period"]
    if not 1 <= lag < n:
        raise ValueError("RPE lag must be positive and below the sequence length")
    mount = np.eye(4)
    if np.shape(config["R_BL"]) != (3, 3) or np.shape(config["p_BL"]) != (3,):
        raise ValueError("invalid mount geometry")
    mount[:3, :3], mount[:3, 3] = config["R_BL"], config["p_BL"]
    rigid(mount)
    output.mkdir(parents=True, exist_ok=False)
    results = {}
    report = {"schema": "external-odometry-v1", "frames": n, "period_s": dt, "lag_frames": lag,
              "deskew": "previous-estimated-se3-to-start" if causal else "off",
              "max_range_m": RANGE_M, "min_points": MIN_POINTS,
              "velocity": "pose derivative, centered inside, one-sided at endpoints",
              "algorithms": results}
    for name in methods:
        record = results[name] = {"scores": None}
        try:
            backend = Kiss() if name == "kiss" else Open3D(name)
            record.update(backend.info)
            lidar, times = estimate(source/"tof.csv", n, dt, backend, causal)
            record["timing_ms"] = {"mean": float(times.mean()*1000),
                                   "p95": float(np.quantile(times, .95)*1000)}
            est = body_trajectory(lidar, mount, dt)
            dest = output / name
            dest.mkdir()
            np.savetxt(dest/"estimate.csv", est, fmt="%.17g", delimiter=",", header=POSE, comments="")
            np.savetxt(dest/"compute_ms.txt", times*1000)
            export_path(dest/"estimate", est)
        except (ValueError, RuntimeError, ImportError, np.linalg.LinAlgError) as exc:
            record["error"] = f"{type(exc).__name__}: {exc}"
    # Only after every algorithm stops do we load the reference for scoring.
    ref = in_first_body(rows(source/"poses.csv", POSE))
    if (len(ref) != n or not np.array_equal(ref[:, 0], np.arange(n))
            or not np.allclose(ref[:, 1], np.arange(n)*dt, rtol=0, atol=1e-9)):
        raise ValueError("reference does not cover the nominal frame grid")
    report["reference_path_m"] = float(np.linalg.norm(np.diff(ref[:, 2:5], axis=0), axis=1).sum())
    report["inputs_sha256"] = {k: digest(source/k) for k in ("config.json", "tof.csv", "poses.csv")}
    export_path(output/"reference", ref)
    for name, record in results.items():
        if "error" not in record:
            scores = pose_scores(ref, rows(output/name/"estimate.csv", POSE), lag)
            scores["alignment"] = "first_body_frame_only"
            record["scores"] = scores
    report["failed_runs"] = sum("error" in r for r in results.values())
    report["failed_run_fraction"] = report["failed_runs"] / len(results)
    save(output/"report.json", report)
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--lag", type=int, default=10)
    parser.add_argument("--methods", choices=METHODS, nargs="+", default=list(METHODS))
    parser.add_argument("--no-deskew", action="store_true")
    args = parser.parse_args()
    report = run(args.source, args.output, args.methods, args.lag, not args.no_deskew)
    print(json.dumps(report, indent=2, allow_nan=False))
    return 2 if report["failed_runs"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
