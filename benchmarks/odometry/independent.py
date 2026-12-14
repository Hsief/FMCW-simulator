"""Independent full-rate check. No imports from the generator or the first scorer."""
from pathlib import Path
import argparse
import hashlib
import json
import math

import numpy as np
from scipy.interpolate import make_interp_spline
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parents[2] / 'docs/paper/long'


def rms(values):
    return np.linalg.norm(values.ravel()) / math.sqrt(len(values))


def evaluate(ref_path, tum):
    samples = np.loadtxt(tum)
    ref = np.loadtxt(ref_path, delimiter=',', skiprows=1)
    t, p = samples[:, 0], samples[:, 1:4]
    if np.any(np.diff(t) <= 0) or t[0] < ref[0, 0] or t[-1] > ref[-1, 0]:
        raise ValueError('time outside reference')
    q = ref[:, 4:8]
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    flips = np.where(np.einsum('ij,ij->i', q[:-1], q[1:]) < 0, -1, 1)
    q[1:] *= np.cumprod(flips)[:, None]
    # Evaluate a B-spline basis rather than the original piecewise polynomial.
    spline = make_interp_spline(ref[:, 0], ref[:, 1:8], bc_type='natural')
    gt = spline(t)
    xyz = gt[:, :3]
    G, E = Rotation.from_quat(gt[:, 3:]), Rotation.from_quat(samples[:, 4:8])
    A = G[0] * E[0].inv()
    d = A.apply(p - p[0]) - (xyz - xyz[0])
    path = np.linalg.norm(np.diff(xyz, axis=0), axis=1).sum()
    end = np.linalg.norm(d[-1])
    # Differentiate the local second-order interpolant using adjacent secants.
    h = np.diff(t)[:, None]
    u = np.diff(p, axis=0) / h
    centre = (h[1:] * u[:-1] + h[:-1] * u[1:]) / (h[:-1] + h[1:])
    v = A.apply(np.vstack((u[0], centre, u[-1])))
    phi = np.rad2deg((G.inv() * A * E).magnitude())
    out = dict(poses=len(t), path_m=path, ate_rmse_m=rms(d), horizontal_m=rms(d[:, :2]),
               vertical_m=rms(d[:, 2]), velocity_rmse_mps=rms(v - spline(t, nu=1)[:, :3]),
               orientation_rmse_deg=rms(phi), endpoint_error_m=end, endpoint_error_deg=phi[-1],
               endpoint_m_per_km=1000 * end / path)
    for lag, prefix in ((10, 'rpe_rmse'), (100, 'rpe10')):
        # Transport estimated increments directly into the reference world frame.
        B = G[:-lag] * E[:-lag].inv()
        rel = B.apply(p[lag:] - p[:-lag]) - (xyz[lag:] - xyz[:-lag])
        turn = G[lag:].inv() * B * E[lag:]
        out[prefix + '_m'] = rms(rel)
        out[prefix + '_deg'] = rms(np.rad2deg(turn.magnitude()))
    return out


def verify(base, arm, expected, route_sha):
    route = base / 'route.csv'
    tum = base / ('blind/kiss.tum' if arm == 'kiss' else f'runs/one/{arm}/results/estimated.tum')
    for file, sha in ((route, route_sha), (tum, expected['estimate_sha256'])):
        if hashlib.sha256(file.read_bytes()).hexdigest() != sha:
            raise ValueError(f'input mismatch {file}')
    metrics = evaluate(route, tum)
    for name, v in metrics.items():
        if not math.isclose(v, expected[name], abs_tol=1e-9, rel_tol=1e-9):
            raise ValueError((str(tum), name, v, expected[name]))
    print(base.name, arm, metrics)
    return {k: float(abs(v - expected[k])) for k, v in metrics.items()}


def main(raw):
    errors = []
    for scene in ('street', 'tunnel', 'alpine'):
        for condition in ('ideal', '17'):
            case = scene + '-' + condition
            report = json.loads((ROOT / (case + '.json')).read_text('utf8'))['report']
            for arm in ('false', 'true', 'kiss'):
                errors.append(verify(raw / ('l1k-' + case), arm, report['arms'][arm],
                                     report['input']['hashes']['route.csv']))
    lap = json.loads((ROOT / 'lap.json').read_text('utf8'))
    errors.append(verify(raw / 'alpine-lap', 'kiss', lap, lap['hashes']['route.csv']))
    print('independent trajectories', len(errors))
    print('maximum absolute differences', json.dumps({k:max(d[k] for d in errors) for k in errors[0]}))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('raw', type=Path)
    main(parser.parse_args().raw)
