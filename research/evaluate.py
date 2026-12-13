"""Post-run scoring. Only this side joins measurements to simulator references."""
from contextlib import ExitStack

import numpy as np

from native_io import DETECTIONS, OBS, TOF, TRUTH, clouds, export_cloud, rotations


def ratio(a, b):
    return float(a / b) if b else None


def angle_deg(rotation):
    skew = rotation - rotation.swapaxes(1, 2)
    sin = np.linalg.norm(skew, axis=(1, 2)) / np.sqrt(8)
    cos = (np.trace(rotation, axis1=1, axis2=2) - 1) / 2
    return np.degrees(np.arctan2(sin, cos))


def pose_scores(ref, est, lag=1):
    if (lag < 1 or ref.shape != est.shape or not np.array_equal(ref[:, 0], np.arange(len(ref)))
            or not np.array_equal(est[:, 0], ref[:, 0]) or np.any(np.diff(ref[:, 1]) <= 0)
            or not np.allclose(est[:, 1], ref[:, 1], rtol=0, atol=1e-9)):
        raise ValueError("expected complete trajectories on the same ordered frame/timestamp grid")
    translation = ref[:, 2:5] - est[:, 2:5]
    path = np.linalg.norm(np.diff(ref[:, 2:5], axis=0), axis=1).sum()
    end = np.linalg.norm(translation[-1])
    r_ref, r_est = rotations(ref), rotations(est)
    rotation_error = angle_deg(r_ref.swapaxes(1, 2) @ r_est)

    def rmse(delta):
        return float(np.sqrt(np.sum(delta**2) / len(delta)))

    def relative(poses, rot):
        inv = rot[:-lag].swapaxes(1, 2)
        delta = poses[lag:, 2:5] - poses[:-lag, 2:5]
        return (inv @ delta[..., None])[..., 0], inv @ rot[lag:]

    report = {"alignment": "none", "poses": len(ref), "path_m": float(path),
              "ate_rmse_m": rmse(translation), "orientation_rmse_deg": rmse(rotation_error),
              "velocity_rmse_mps": rmse(ref[:, 9:] - est[:, 9:]),
              "endpoint_error_m": float(end), "endpoint_error_deg": float(rotation_error[-1]),
              "endpoint_error_per_path": ratio(end, path), "rpe_lag_frames": lag,
              "rpe_pairs": max(0, len(ref)-lag), "rpe_rmse_m": None, "rpe_rmse_deg": None}
    if len(ref) > lag:
        p, r = relative(ref, r_ref)
        q, s = relative(est, r_est)
        report["rpe_rmse_m"] = rmse(p - q)
        report["rpe_rmse_deg"] = rmse(angle_deg(r.swapaxes(1, 2) @ s))
    return report


def observation_scores(source, frames, cloud_dir=None, predictions=None, trajectory=None, mount=None):
    """Match on exact (frame,ray_id), never by row number after dropout."""
    observed = ideal = tp = fp = fn = tn = 0
    mean = np.zeros(2)
    scatter = np.zeros((2, 2))
    static_count = 0
    map_sse = 0.0
    evaluate_map = trajectory is not None and mount is not None
    if evaluate_map:
        offset = np.asarray(mount, dtype=np.float64)
        if offset.shape != (3,) or not np.all(np.isfinite(offset)):
            raise ValueError("expected a finite LiDAR mount vector")
    if cloud_dir is not None:
        cloud_dir.mkdir()
    with ExitStack() as resources:
        observers = [clouds(source / name, schema, frames) for name, schema in
                     (("obs.csv", OBS), ("tof.csv", TOF), ("truth.csv", TRUTH))]
        if predictions:
            observers.append(clouds(predictions, DETECTIONS, frames))
        for observer in observers:
            resources.callback(observer.close)
        for i, (scan, tof, gt, *labels) in enumerate(zip(*observers, strict=True)):
            if not np.array_equal(scan[:, :-1], tof):
                raise ValueError(f"paired range observations differ in frame {i}")
            indexes = np.searchsorted(gt[:, 1], scan[:, 1])
            if (np.any(indexes >= len(gt))
                    or not np.array_equal(gt[indexes, 1:3], scan[:, 1:3])):
                raise ValueError(f"unmatched ray or ring in frame {i}")
            if not np.isin(gt[:, 14], (0, 1)).all():
                raise ValueError("nonbinary truth label")
            if cloud_dir is not None:
                export_cloud(cloud_dir, i, scan)
            if evaluate_map:
                # Fixed orientation and R_BL=I for the reference road fixture.
                # Use nominal times only. GT membership is a scoring mask.
                static = gt[indexes, 14] == 0
                body = trajectory[i, 2:5] + scan[static, 3:4] * trajectory[i, 9:12]
                hit = body + offset + scan[static, 4:7]
                map_sse += float(np.sum((hit - gt[indexes[static], 10:13])**2))
                static_count += int(np.count_nonzero(static))
            ideal += len(gt)
            if len(scan):
                # Merge centered second moments one frame at a time to avoid
                # cancellation for tiny variance around a nonzero offset.
                errors = scan[:, 7:9] - gt[indexes, 8:10]
                frame_mean = errors.mean(axis=0)
                centered = errors - frame_mean
                delta = frame_mean - mean
                weight = len(scan) / (observed + len(scan))
                scatter += centered.T @ centered + np.outer(delta, delta) * (observed * weight)
                mean += delta * weight
                observed += len(scan)
            if labels:
                predicted = labels[0]
                if (not np.array_equal(predicted[:, 1], scan[:, 1])
                        or not np.isin(predicted[:, 2], (0, 1)).all()):
                    raise ValueError(f"invalid or incomplete predictions in frame {i}")
                dyn, pred = gt[indexes, 14] == 1, predicted[:, 2] == 1
                tp += int(np.count_nonzero(dyn & pred))
                fp += int(np.count_nonzero(~dyn & pred))
                fn += int(np.count_nonzero(dyn & ~pred))
                tn += int(np.count_nonzero(~dyn & ~pred))
    rmse = np.sqrt(scatter.diagonal() / observed + mean**2) if observed else [None, None]
    scale = np.sqrt(scatter[0, 0] * scatter[1, 1])
    result = {"ideal_hits": ideal, "measured_hits": observed, "hit_retention": ratio(observed, ideal),
              "paired_tof_match": True,
              "mean_range_error_m": mean[0] if observed else None,
              "mean_doppler_error_mps": mean[1] if observed else None,
              "range_doppler_error_correlation": ratio(scatter[0, 1], scale),
              "range_rmse_m": rmse[0], "doppler_rmse_mps": rmse[1]}
    if predictions:
        result["dynamic_points"] = {"tp": tp, "fp": fp, "fn": fn, "tn": tn,
                                    "precision": ratio(tp, tp+fp), "recall": ratio(tp, tp+fn),
                                    "f1": ratio(2*tp, 2*tp+fp+fn)}
    if evaluate_map:
        result["irls_static_map"] = {
            "points": static_count,
            "matched_hit_rmse_m": (map_sse / static_count)**0.5 if static_count else None}
    return result
