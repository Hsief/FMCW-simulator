"""Strict, frame-streaming readers and observation-only point cloud exporters."""
import csv
from itertools import groupby
from pathlib import Path

import numpy as np


TOF = "frame,ray_id,ring,dt_scan,x,y,z,range"
OBS = TOF + ",doppler"
TRUTH = ("frame,ray_id,ring,dt_scan,t_emit,x,y,z,range,doppler,hit_x_W,hit_y_W,"
         "hit_z_W,object_id,is_dynamic,vx,vy,vz")
POSE = "frame,t,x,y,z,qx,qy,qz,qw,vx,vy,vz"
IMU = "t,ax,ay,az,gx,gy,gz"
DETECTIONS = "frame,ray_id,predicted_dynamic"

# Explicit little-endian, no implicit NumPy alignment. The order puts XYZ first
# for tools that consume only standard PLY vertex fields.
POINT = np.dtype([(k, "<f4") for k in ("x", "y", "z", "range", "doppler", "dt_scan")]
                 + [("ray_id", "<u4"), ("ring", "<u4")])


def header(stream, schema):
    if stream.readline().rstrip("\r\n") != schema:
        raise ValueError(f"{stream.name}: expected CSV header {schema}")


def rows(path, schema):
    """Small dense tables only. Never coerce missing data to zeros."""
    with Path(path).open(encoding="utf-8") as stream:
        header(stream, schema)
        table = np.loadtxt(stream, delimiter=",", comments=None, ndmin=2)
    if not len(table) or table.shape[1] != len(schema.split(",")) or not np.isfinite(table).all():
        raise ValueError(f"{path}: empty, malformed or nonfinite table")
    return table


def clouds(path, schema, frames):
    """Yield a float64 matrix per frame including completely empty scans."""
    width = len(schema.split(","))
    with Path(path).open(encoding="utf-8", newline="") as stream:
        header(stream, schema)
        next_frame = 0
        for frame, group in groupby(csv.reader(stream, strict=True), lambda row: int(row[0])):
            if not next_frame <= frame < frames:
                raise ValueError(f"{path}: unordered or out-of-range frame {frame}")
            while next_frame < frame:
                yield np.empty((0, width))
                next_frame += 1
            scan = np.asarray(list(group), dtype=np.float64)
            if (scan.shape[1] != width or not np.isfinite(scan).all()
                    or np.any(np.diff(scan[:, 1]) <= 0)):
                raise ValueError(f"{path}: malformed frame or duplicate/unsorted rays at {frame}")
            ids = scan[:, 1:2 if schema == DETECTIONS else 3]
            if np.any((ids < 0) | (ids > 0xffffffff) | (ids != np.floor(ids))):
                raise ValueError(f"{path}: invalid unsigned identifiers at {frame}")
            yield scan
            next_frame += 1
        while next_frame < frames:
            yield np.empty((0, width))
            next_frame += 1


def pack(scan):
    packed = np.empty(len(scan), dtype=POINT)
    for name, index in zip(POINT.names, (4, 5, 6, 7, 8, 3, 1, 2), strict=True):
        packed[name] = scan[:, index]
    if any(not np.isfinite(packed[k]).all() for k in POINT.names):
        raise ValueError("observation exceeds float32 point layout")
    return packed


def export_cloud(root, frame, scan):
    """One local FLU frame per file. No intensity, labels or truth metadata."""
    data = pack(scan)
    base = root / f"{frame:06d}"
    data.tofile(base.with_suffix(".bin"))
    np.savez_compressed(base.with_suffix(".npz"), **{k: data[k] for k in POINT.names})
    n = len(data)
    pcd = ("# .PCD v0.7 - Point Cloud Data file format\nVERSION 0.7\n"
           f"FIELDS {' '.join(POINT.names)}\nSIZE 4 4 4 4 4 4 4 4\n"
           "TYPE F F F F F F U U\nCOUNT 1 1 1 1 1 1 1 1\n"
           f"WIDTH {n}\nHEIGHT 1\nVIEWPOINT 0 0 0 1 0 0 0\nPOINTS {n}\nDATA binary\n")
    ply = ("ply\nformat binary_little_endian 1.0\n"
           f"element vertex {n}\n" + "".join(
               f"property {'uint' if POINT[k].kind == 'u' else 'float'} {k}\n"
               for k in POINT.names) + "end_header\n")
    for suffix, preamble in ((".pcd", pcd), (".ply", ply)):
        with base.with_suffix(suffix).open("wb") as stream:
            stream.write(preamble.encode("ascii"))
            data.tofile(stream)


def rotations(poses):
    """Body-to-world rotations from xyzw quaternions."""
    q = poses[:, 5:9]
    norm = np.linalg.norm(q, axis=1)
    if np.max(np.abs(norm - 1)) > 1e-6:
        raise ValueError("invalid non-unit pose quaternion")
    x, y, z, w = (q / norm[:, None]).T
    return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w),
                     2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w),
                     2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], axis=1).reshape(-1, 3, 3)


def export_path(base, poses):
    # TUM timestamps in seconds, pose quaternion xyzw. KITTI-style 3x4 rows
    # are T_WB in the original axes, not KITTI camera coordinates.
    matrices = np.concatenate([rotations(poses), poses[:, 2:5, None]], axis=2)
    np.savetxt(base.with_suffix(".tum"), poses[:, 1:9], fmt="%.17g")
    np.savetxt(base.with_suffix(".kitti.txt"), matrices.reshape(-1, 12), fmt="%.17g")
