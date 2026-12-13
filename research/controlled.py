"""Matched ablations on native constant-translation fixtures, not a 6-DoF SLAM benchmark."""
import argparse
import csv
import hashlib
import json
import platform
from pathlib import Path
import subprocess
import tempfile

import numpy as np
import scipy
from scipy.spatial import cKDTree

from native_io import OBS, POSE, TOF, clouds, rows

SEEDS = (17, 43, 113, 271, 997)
SIGMAS = (0., .05, .1, .2, .5, 1.)
FRACTIONS = (.10, .25, .50)
PERIOD = .1
GEOM_SCALE = .04  # metres, fixed for every condition
DOPPLER_SCALE = .1  # m/s, deliberately not retuned across stress tests
ITERATIONS = 8


def normal_field(xyz):
    """Local PCA on the previous raw scan. Discard poorly supported patches."""
    if len(xyz) < 12:
        raise ValueError('too few observations to fit normals')
    distances, indices = cKDTree(xyz).query(xyz, k=12)
    p = xyz[indices]
    p -= p.mean(axis=1, keepdims=True)
    vals, vecs = np.linalg.eigh(p.transpose(0, 2, 1) @ p)
    valid = ((distances[:, -1] < 1.50) & (vals[:, 1] > .005)
             & (vals[:, 0] < .08 * vals[:, 1]))
    return vecs[:, :, 0], valid


def directions(xyz):
    radii = np.linalg.norm(xyz, axis=1)
    if np.any(radii <= 0) or not np.isfinite(radii).all():
        raise ValueError('invalid optical direction')
    return xyz / radii[:, None]


class Pair:
    """Only measured geometry and within-scan timestamps cross this boundary."""

    def __init__(self, previous, current, period):
        if (not np.isfinite(period) or period <= 0 or
                any(scan.ndim != 2 or scan.shape[1] != 8 or not np.isfinite(scan).all()
                    or np.any(scan[:, 3] < 0) or np.any(scan[:, 3] >= period)
                    for scan in (previous, current))):
            raise ValueError('expected two ToF tables on [0, period)')
        self.p = previous[:, 4:7]
        self.q = current[:, 4:7]
        self.tp = previous[:, 3]
        self.tq = current[:, 3] + period
        self.u = directions(self.q)
        self.n, self.valid = normal_field(self.p)
        self.initial = self.correspond(np.zeros(3))

    def correspond(self, v):
        # In the previous scan's start frame, a static return is x + t*v.
        ref = self.p + self.tp[:, None] * v
        query = self.q + self.tq[:, None] * v
        dist, j = cKDTree(ref).query(query)
        ok = (dist < 1.0) & self.valid[j]
        j = j[ok]
        if len(j) < 12:
            raise ValueError('insufficient plane correspondences')
        normals = self.n[j]
        a = normals * (self.tq[ok] - self.tp[j])[:, None]
        b = np.einsum('ij,ij->i', normals, self.p[j] - self.q[ok])
        return a, b

    def estimate(self, doppler=None, subset=None):
        """Identical solver for both arms. No Doppler vector is passed in the off arm."""
        if doppler is None:
            hd = np.zeros((3, 3))
            bd = np.zeros(3)
        else:
            if doppler.shape != (len(self.u),) or not np.isfinite(doppler).all():
                raise ValueError('Doppler and current rays must align')
            u = self.u if subset is None else self.u[subset]
            d = doppler if subset is None else doppler[subset]
            hd = (u.T @ u) / DOPPLER_SCALE**2
            bd = -(u.T @ d) / DOPPLER_SCALE**2
        v = np.zeros(3)
        for iteration in range(ITERATIONS):
            a, b = self.initial if not iteration else self.correspond(v)
            h = a.T @ a / GEOM_SCALE**2 + hd
            rhs = a.T @ b / GEOM_SCALE**2 + bd
            v, _, rank, _ = np.linalg.lstsq(h, rhs, rcond=1e-10)
        if not np.isfinite(v).all():
            raise ValueError('nonfinite velocity')
        return v, rank


def spectrum(a):
    if not len(a):
        raise ValueError('empty design')
    lam, q = np.linalg.eigh(a.T @ a / len(a))
    return [*lam, lam[-1] / lam[0] if lam[0] > lam[-1] * 1e-10 else np.inf,
            abs(q[0, 0]), len(a)]


def conditions(pair, measured, seed, frame):
    """Nested radial perturbations use common random numbers across conditions."""
    rng = np.random.default_rng(np.random.SeedSequence([seed, frame]))
    z = rng.standard_normal(len(measured))
    order = rng.permutation(len(measured))
    yield 'geometry', None, None
    for sigma in SIGMAS:
        yield f'sigma_{sigma:g}', measured + sigma * z, None
    base = measured + .1 * z
    for fraction in FRACTIONS:
        subset = order[:round(len(order) * fraction)]
        d = base.copy()
        d[subset] += 4 * pair.u[subset, 0]
        yield f'coherent_{fraction:g}', d, None
    # Limit the velocity channel only. Both treatments keep the complete geometry
    # and the same number of radial measurements in each pair.
    lateral = np.flatnonzero(np.abs(pair.u[:, 0]) <= np.sin(np.radians(6)))
    if len(lateral) < 3:
        raise ValueError('insufficient lateral returns')
    yield 'wide_matched', base, order[:len(lateral)]
    yield 'lateral_only', base, lateral


def track(tof_file, obs_file, count, seed):
    """Isolated from config, labels, poses, object motion and reference velocities."""
    estimates, spectra, deficiencies = {}, {}, {}
    previous = None
    paired = zip(clouds(tof_file, TOF, count), clouds(obs_file, OBS, count), strict=True)
    for i, (tof, obs) in enumerate(paired):
        if not np.array_equal(tof, obs[:, :8]):
            raise ValueError(f'geometry/time mismatch at frame {i}')
        if previous is not None:
            pair = Pair(previous, tof, PERIOD)
            g = spectrum(pair.initial[0] / PERIOD)
            for name, d, subset in conditions(pair, obs[:, 8], seed, i):
                v, rank = pair.estimate(d, subset)
                estimates.setdefault(name, []).append(v)
                deficiencies[name] = deficiencies.get(name, 0) + int(rank < 3)
                if d is not None:
                    u = pair.u if subset is None else pair.u[subset]
                    spectra.setdefault(name, []).append(g + spectrum(u))
        previous = tof
    return estimates, spectra, deficiencies


def rmse(error):
    return np.sqrt(np.mean(np.sum(error**2, axis=1)))


def score(poses, estimates):
    """Score only after the entire sequence has been estimated."""
    if (len(poses) != len(estimates)+1 or not np.allclose(poses[:, 5:9], [0, 0, 0, 1])
            or not np.allclose(np.diff(poses[:, 1]), PERIOD)):
        raise ValueError('requires fixed identity orientation and 10 Hz')
    gt = poses[:, 2:5] - poses[0, 2:5]
    velocity = np.diff(gt, axis=0) / PERIOD
    if not np.allclose(velocity, velocity[0]):
        raise ValueError('nonconstant translation in fixture')
    pred = np.vstack([np.zeros(3), np.cumsum(estimates, axis=0) * PERIOD])
    e = pred - gt
    rpe = rmse(e[10:] - e[:-10]) if len(e) > 10 else None
    return [rmse(np.asarray(estimates) - velocity), rmse(e), np.linalg.norm(e[-1]), rpe]


def csv_out(path, fields, data):
    with path.open('w', newline='', encoding='ascii') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(fields)
        w.writerows(data)


def input_hashes(out, inputs):
    data = []
    for entry in inputs:
        args = entry['options']
        options = dict(zip(args[::2], args[1::2], strict=True))
        data.append([options['--scene'], options['--seed'],
                     *(entry['sha256'][k] for k in ('obs.csv', 'tof.csv', 'poses.csv'))])
    csv_out(out / 'inputs.csv', ['scene', 'seed', 'obs_sha256', 'tof_sha256', 'poses_sha256'], data)


def run(native, out, frames=21):
    if frames < 2:
        raise ValueError('need at least two frames')
    out.mkdir(parents=True, exist_ok=False)
    results, spectra_rows, inputs = [], [], []
    for scene in ['street', 'tunnel', 'dynamic']:
        for seed in SEEDS:
            with tempfile.TemporaryDirectory(dir=out) as temp:
                folder = Path(temp) / 'native'
                options = ['--scene', scene, '--frames', str(frames), '--level', '1',
                           '--rate', '10', '--columns', '180', '--seed', str(seed),
                           '--range-sigma', '0.02', '--correlation', '0', '--dropout', '0',
                           '--doppler-sigma', '0', '--threads', '1']
                subprocess.run([str(native.resolve()), '--out', str(folder), *options], check=True)
                tof, obs = folder / 'tof.csv', folder / 'obs.csv'
                estimates, spectral, deficient = track(tof, obs, frames, seed)
                poses = rows(folder / 'poses.csv', POSE)
                for condition, values in estimates.items():
                    metrics = score(poses, values)
                    results.append([scene, seed, condition, *metrics[:3], deficient[condition], metrics[3]])
                for key in ['sigma_0.1', 'wide_matched', 'lateral_only']:
                    spectra_rows.append([scene, seed, key, *np.median(spectral[key], axis=0)])
                inputs.append(dict(options=options,
                                   sha256={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                                           for p in [obs, tof, folder / 'poses.csv']}))
    input_hashes(out, inputs)
    csv_out(out / 'scores.csv', ['scene', 'seed', 'condition', 'velocity_rmse_mps', 'ate_m',
                                  'end_error_m', 'rank_deficient_pairs', 'rpe_1s_m'], results)
    cols = [s + '_' + k for s in ('g', 'd') for k in
            ('min', 'mid', 'max', 'condition', 'weak_abs_x', 'count')]
    csv_out(out / 'spectra.csv', ['scene', 'seed', 'condition', *cols], spectra_rows)
    reduced = []
    for scene, name in dict.fromkeys((r[0], r[2]) for r in results):
        match = {r[1]: r[3:] for r in results if r[0] == scene and r[2] == name}
        ref = {r[1]: r[3] for r in results if r[0] == scene and r[2] == 'geometry'}
        scores = np.asarray([match[k] for k in SEEDS], dtype=float)
        deltas = scores[:, 0] - [ref[k] for k in SEEDS]
        reduced.append([scene, name, *scores[:, :3].mean(axis=0), scores[:, 0].std(ddof=1),
                        deltas.mean(), deltas.std(ddof=1), int((deltas < 0).sum()),
                        int(scores[:, 3].sum()), scores[:, 4].mean() if frames > 10 else None])
    csv_out(out / 'summary.csv', ['scene', 'condition', 'mean_velocity_rmse_mps', 'mean_ate_m',
           'mean_end_error_m', 'sd_velocity_rmse_mps', 'paired_delta_mean_mps',
           'paired_delta_sd_mps', 'paired_wins', 'rank_deficient_pairs', 'mean_rpe_1s_m'], reduced)
    (out / 'manifest.json').write_text(json.dumps(dict(
        python=platform.python_version(), numpy=np.__version__, scipy=scipy.__version__,
        simulator_sha256=hashlib.sha256(native.read_bytes()).hexdigest(), inputs=inputs), indent=2),
        encoding='ascii')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--native', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--frames', type=int, default=21)
    args = parser.parse_args()
    run(args.native, args.out, args.frames)
