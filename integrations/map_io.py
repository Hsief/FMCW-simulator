"""Observation-only maps in the estimator's coordinate gauge.

This is scan accumulation, not another odometry solver or loop-closure backend.
The retained Doppler value is the first return in each voxel, not a static label.
"""

from pathlib import Path
import hashlib
import os

import numpy as np


def file_sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def artifact(path):
    path = Path(path).resolve()
    return {"path": str(path), "bytes": path.stat().st_size,
            "sha256": file_sha256(path)}


def validate_transform(transform):
    value = np.asarray(transform, dtype=float)
    if (value.shape != (4, 4) or not np.isfinite(value).all()
            or not np.allclose(value[3], [0, 0, 0, 1], atol=1e-7, rtol=0)
            or not np.allclose(value[:3, :3].T @ value[:3, :3], np.eye(3), atol=1e-4, rtol=0)
            or not np.isclose(np.linalg.det(value[:3, :3]), 1, atol=1e-4, rtol=0)):
        raise ValueError("Estimated transform must be finite SE(3); no identity fallback is allowed")
    return value


class EstimatedMap:
    """One measured return per voxel, placed using an estimated optical pose."""

    def __init__(self, voxel_size=0.15, max_voxels=2_000_000):
        if not np.isfinite(voxel_size) or voxel_size <= 0:
            raise ValueError("map_voxel_size must be positive")
        self.voxel_size = float(voxel_size)
        self.max_voxels = max_voxels
        self.voxels = {}
        self.input_points = 0
        self.frames = 0

    def add(self, points, doppler, pose, frame_index):
        pose = validate_transform(pose)
        world = np.asarray(points) @ pose[:3, :3].T + pose[:3, 3]
        if not np.isfinite(world).all():
            raise ValueError("Nonfinite point after applying estimated pose")
        cells = np.floor(world / self.voxel_size).astype(np.int64)
        _, first, counts = np.unique(cells, axis=0, return_index=True, return_counts=True)
        for index, count in zip(first, counts):
            key = tuple(int(x) for x in cells[index])
            if key in self.voxels:
                self.voxels[key][5] += int(count)
            else:
                if len(self.voxels) >= self.max_voxels:
                    raise ValueError("Map exceeded 2,000,000 voxels; increase map_voxel_size")
                self.voxels[key] = [*world[index].tolist(), float(doppler[index]),
                                    int(frame_index), int(count)]
        self.input_points += len(points)
        self.frames += 1

    def write(self, path):
        path = Path(path).resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
        dtype = np.dtype([(name, "<f4") for name in ("x", "y", "z", "doppler")]
                         + [("frame_index", "<u4"), ("observations", "<u4")])
        values = np.array([tuple(self.voxels[key]) for key in sorted(self.voxels)], dtype=dtype)
        if not len(values):
            raise ValueError("Cannot publish an empty estimated map")
        if any(not np.isfinite(values[name]).all() for name in ("x", "y", "z", "doppler")):
            raise ValueError("Estimated map exceeds float32 range")
        header = ("ply\nformat binary_little_endian 1.0\n"
                  "comment accumulated observations using estimated T_world_lidar; no reference poses\n"
                  "comment Doppler is first-observation signed range rate, positive away, m/s\n"
                  f"element vertex {len(values)}\n"
                  "property float x\nproperty float y\nproperty float z\nproperty float doppler\n"
                  "property uint frame_index\nproperty uint observations\nend_header\n")
        temporary = path.with_name(path.name + ".partial")
        with temporary.open("wb") as stream:
            stream.write(header.encode("ascii"))
            values.tofile(stream)
        os.replace(temporary, path)
        return artifact(path)
