"""Boreas-RT Aeva residual extraction. Offline reference evaluation only.

Run python research/realio.py --help from the repository. No Doppler-based
selection, tuning of sign, time shift or correction of the reference.
"""
import argparse
import hashlib
import json
from collections import deque
from pathlib import Path

import numpy as np
import scipy
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation, Slerp


AEVA = np.dtype([(k, '<f4') for k in ('x', 'y', 'z', 'doppler', 'intensity',
                                      'quality', 'reflectivity', 'offset_ns')] + [('flags', '<u8')])
POSE = ('GPSTime,easting,northing,altitude,vel_east,vel_north,vel_up,'
        'roll,pitch,heading,angvel_z,angvel_y,angvel_x').split(',')
NEIGHBOR = 5


def require(cond, why):
    if not cond:
        raise ValueError(why)


def decode(data):
    require(len(data) > 0 and len(data) % AEVA.itemsize == 0, 'Expected 40-byte Aeva returns')
    raw = np.frombuffer(data, dtype=AEVA)
    offsets = raw['offset_ns']
    require(np.isfinite(offsets).all() and offsets.min() >= 0 and
            offsets.max() < 110_000_000 and offsets.max() >= 1_000_000,
            'Unexpected Aeva offset units or scan duration (ns required)')
    return raw


def table(path):
    with path.open(encoding='utf-8-sig') as f:
        require(f.readline().strip().split(',')[:len(POSE)] == POSE, 'Unexpected pose columns')
        rows = np.loadtxt(f, delimiter=',', usecols=range(len(POSE)))
    require(rows.ndim == 2 and len(rows) >= 2 and np.isfinite(rows).all(), 'Bad reference data')
    require(np.all(np.diff(rows[:, 0]) > 0), 'Reference timestamps must increase')
    return rows


def transform(path):
    t = np.loadtxt(path)
    require(t.shape == (4, 4) and np.all(np.isfinite(t)) and
            np.allclose(t[3], [0, 0, 0, 1], rtol=0, atol=1e-8), 'Invalid homogeneous transform')
    r = t[:3, :3]
    require(np.linalg.det(r) > 0 and np.allclose(r.T @ r, np.eye(3), rtol=0, atol=1e-5),
            'Improper or non-orthogonal calibration')
    return t


def orientation(rows):
    # pyboreas C_enu_sensor = Rx(-roll) Ry(-pitch) Rz(-heading)
    return Rotation.from_euler('XYZ', -rows[:, 7:10])


def optical_twist(rows, sensor_to_body):
    """Compute optical-centre velocity and angular rate expressed in Aeva axes."""
    v_body = orientation(rows).inv().apply(rows[:, 4:7])
    omega = rows[:, [12, 11, 10]]
    rot = sensor_to_body[:3, :3]
    lever = np.cross(omega, sensor_to_body[:3, 3])
    return (v_body + lever) @ rot, omega @ rot, lever @ rot


def interpolate(t, values, q):
    """Only interpolate within reference support. No sample clamping."""
    return np.column_stack([np.interp(q, t, a, left=np.nan, right=np.nan) for a in values.T])


class Reference:
    def __init__(self, root, paths):
        csvs = [root / 'applanix' / k for k in ('aeva_poses.csv', 'gps_post_process.csv')]
        matrices = [root / 'calib' / k for k in ('T_applanix_lidar.txt', 'T_aeva_lidar.txt')]
        a, g = map(table, csvs)
        ids = np.array([int(p.stem) for p in paths], dtype=np.int64)
        require(np.array_equal(ids, a[:, 0]), 'Unmatched scan and aeva_poses timestamps')
        self.epoch_us = int(ids[0])
        self.stamps = (ids - self.epoch_us) * 1e-6
        # gps_post_process stores seconds, aeva_poses integer microseconds.
        self.times = g[:, 0] - self.epoch_us * 1e-6
        require(np.all(np.abs(np.diff(self.times) - .005) < .001), 'Expected 200 Hz reference')
        require(np.all(np.abs(np.diff(self.stamps) - .1) < .002), 'Expected contiguous 10 Hz scans')
        require(self.times[0] <= 0 and self.times[-1] >= self.stamps[-1], 'No reference coverage')
        ta, tl = map(transform, matrices)
        t_bl = ta @ np.linalg.inv(tl)
        self.v, self.w, self.lever = optical_twist(g, t_bl)
        self.r = Slerp(self.stamps, orientation(a))
        self.p = a[:, 1:4]
        # Check against the already shifted 10 Hz Aeva velocities. No second arm.
        check = orientation(a).inv().apply(a[:, 4:7])
        diff = interpolate(self.times, self.v, self.stamps) - check
        rms = np.sqrt(np.mean(diff ** 2, axis=0))
        require(np.max(rms) < .1, 'Cross-reference discrepancy above 0.1 m/s, check calibration')
        self.audit = dict(reference_files_sha256={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                                  for p in csvs + matrices},
                          optical_velocity_check_xyz_rms_mps=rms.tolist(),
                          lever_arm_applanix_m=t_bl[:3, 3].tolist(),
                          max_reference_gap_s=float(np.diff(self.times).max()))

    def world(self, xyz, times):
        return self.r(times).apply(xyz) + interpolate(self.stamps, self.p, times)


def positions(raw):
    return np.column_stack([raw[k] for k in 'xyz']).astype(np.float64)


def project(xyz, velocity):
    """World-static, receding-positive Doppler. Retain unknowns as NaNs."""
    r = np.linalg.norm(xyz, axis=1)
    u = np.divide(xyz, r[:, None], out=np.full_like(xyz, np.nan, dtype=float),
                  where=(r > 0)[:, None])
    return -np.einsum('ij,ij->i', u, velocity)


def extract(root, out, start_fraction=.3, frames=300, points=1024, seed=20261213):
    paths = sorted((root / 'aeva').glob('*.bin'))
    require(0 <= start_fraction < 1 and frames > 0 and points > 0 and seed >= 0, 'Invalid sample request')
    first = int(len(paths) * start_fraction)
    stop = first + frames
    require(first >= NEIGHBOR and stop + NEIGHBOR < len(paths), 'Insufficient scan context')
    ref = Reference(root, paths)
    hashes = hashlib.sha256()
    pending = deque()
    rows = []
    raw_count = 0
    # Keep only the two-sided context window in memory. No lookahead is
    # available to online estimators. This is an offline residual diagnostic.
    for index in range(first - NEIGHBOR, stop + NEIGHBOR):
        block = paths[index].read_bytes()
        hashes.update(paths[index].name.encode() + hashlib.sha256(block).digest())
        raw = decode(block)
        require(len(raw) >= points, 'Requested sample exceeds return count')
        xyz = positions(raw)
        dt = raw['offset_ns'].astype(np.float64) * 1e-9
        times = ref.stamps[index] + dt
        require(times.max() <= ref.stamps[index + 1] + .0001, 'Point time outside scan')
        ranges = np.linalg.norm(xyz, axis=1)
        geometry = np.isfinite(xyz).all(axis=1) & (ranges > 0)
        world = np.full_like(xyz, np.nan)
        world[geometry] = ref.world(xyz[geometry], times[geometry])
        tree = cKDTree(world[geometry])
        f = None
        if first <= index < stop:
            raw_count += len(raw)
            # Per-scan seeds isolate frame selection from any other sequence.
            rng = np.random.default_rng([seed, int(paths[index].stem)])
            pick = np.sort(rng.choice(len(raw), points, replace=False))
            obs = raw[pick]
            t = times[pick]
            v = interpolate(ref.times, ref.v, t)
            omega = interpolate(ref.times, ref.w, t)
            arm = interpolate(ref.times, ref.lever, t)
            ideal = project(xyz[pick], v)
            measured = obs['doppler'].astype(np.float64)
            ref_valid = np.isfinite(v).all(axis=1) & np.isfinite(omega).all(axis=1)
            valid = (geometry[pick] & ref_valid & np.isfinite(measured) &
                     np.isfinite(obs['quality']) & np.isfinite(obs['reflectivity']))
            f = dict(frame=np.full(points, index, np.int32), point=pick.astype(np.int32),
                     t=t, dt=dt[pick], range=ranges[pick], speed=np.linalg.norm(v, axis=1),
                     omega=np.linalg.norm(omega, axis=1), ref_valid=ref_valid, valid=valid,
                     measured=measured, ideal=ideal, residual=measured - ideal,
                     ideal_no_lever=project(xyz[pick], v - arm),
                     ideal_at_start=project(xyz[pick], interpolate(ref.times, ref.v, np.full(points, ref.stamps[index]))),
                     intensity=obs['intensity'], reflectivity=obs['reflectivity'], quality=obs['quality'],
                     world=world[pick], geometry=geometry[pick])
            for j, k in enumerate('xyz'):
                f[k], f['v' + k] = xyz[pick, j], v[:, j]
        pending.append((tree, f))
        if len(pending) == 2 * NEIGHBOR + 1:
            scan = pending[NEIGHBOR][1]
            ok, coord = scan.pop('geometry'), scan.pop('world')
            persists = ok.copy()
            for neighbor in (pending[0][0], pending[-1][0]):
                dist = neighbor.query(coord[ok], k=1)[0]
                persists[ok] &= dist < .15 + .002 * scan['range'][ok]
            scan['static'] = persists
            rows.append(scan)
            pending.popleft()
    data = {k: np.concatenate([row[k] for row in rows]) for k in rows[0]}
    meta = dict(sequence=root.name, first=first, frames=frames, start_fraction=start_fraction,
                sample_per_scan=points, seed=seed, context_scans=NEIGHBOR,
                raw_returns_in_window=raw_count, valid=int(data['valid'].sum()),
                valid_persistent=int((data['valid'] & data['static']).sum()),
                scan_manifest_sha256=hashes.hexdigest(), numpy=np.__version__, scipy=scipy.__version__,
                **ref.audit)
    out.mkdir(parents=True, exist_ok=True)
    np.savez(out / (root.name + '.npz'), **data)
    (out / (root.name + '.json')).write_text(json.dumps(meta, indent=2, allow_nan=False) + '\n', encoding='utf8')
    return meta


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sequence', nargs='+', type=Path, help='Boreas-RT sequence directories')
    parser.add_argument('--out', type=Path, required=True, help='Private analysis directory outside the repository')
    parser.add_argument('--start-fraction', type=float, default=.30)
    parser.add_argument('--frames', type=int, default=300)
    parser.add_argument('--points', type=int, default=1024)
    parser.add_argument('--seed', type=int, default=20261213)
    args = parser.parse_args()
    for directory in args.sequence:
        print(json.dumps(extract(directory, args.out, args.start_fraction, args.frames, args.points, args.seed)),
              flush=True)
