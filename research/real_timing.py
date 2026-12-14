"""Fixed-candidate convention checks for the Boreas-RT residual pilot.

Only reference velocities are perturbed. No fitting or offset selection.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np

from realio import Reference, interpolate, project, require


SHIFTS_MS = (-20, -10, -5, -2, 2, 5, 10, 20)


def rms(x):
    return float(np.sqrt(np.mean(x*x)))


def evaluate(root, cache, protocol, split):
    meta = json.loads((cache / (root.name + '.json')).read_text(encoding='utf8'))
    require(meta['sequence'] == root.name and all(meta[k] == v for k, v in protocol['sampling'].items()),
            'Cache does not match sampling protocol')
    ref = Reference(root, sorted((root / 'aeva').glob('*.bin')))
    require(ref.audit['reference_files_sha256'] == meta['reference_files_sha256'],
            'Reference file hashes changed since extraction')
    with np.load(cache / (root.name + '.npz'), allow_pickle=False) as data:
        mask = data['valid'] & data['static']
        require(mask.dtype == np.bool_ and mask.size == meta['frames'] * meta['sample_per_scan']
                and mask.sum() == meta['valid_persistent'] and mask.any(), 'Unexpected candidate set')
        kept = {k: data[k][mask] for k in (
            'frame', 'point', 't', 'dt', 'x', 'y', 'z', 'measured', 'residual',
            'ideal', 'ideal_at_start', 'ideal_no_lever')}
    ids = np.column_stack((kept['frame'], kept['point'])).astype('<i8')
    fingerprint = hashlib.sha256(ids.tobytes()).hexdigest()
    t = kept['t']
    t0 = ref.stamps[kept['frame']]
    np.testing.assert_allclose(t, t0 + kept['dt'], rtol=0, atol=1e-12)
    xyz = np.column_stack([kept[k] for k in 'xyz'])
    v = interpolate(ref.times, ref.v, t)
    nominal = project(xyz, v)
    measured = kept['measured']
    reference_error = measured - nominal
    predictions = [('nominal', 0, nominal)]
    for ms in SHIFTS_MS:
        velocity = interpolate(ref.times, ref.v, t + ms * .001)
        predictions.append(('time_shift', ms, project(xyz, velocity)))
    no_lever = project(xyz, v - interpolate(ref.times, ref.lever, t))
    frame_start = project(xyz, interpolate(ref.times, ref.v, t0))
    predictions.extend([('no_lever', '', no_lever), ('frame_start', '', frame_start),
                        ('reversed_prediction', '', -nominal)])
    for key, value in [('ideal', nominal), ('residual', reference_error),
                       ('ideal_no_lever', no_lever), ('ideal_at_start', frame_start)]:
        np.testing.assert_allclose(value, kept[key], rtol=0, atol=1e-12,
                                   err_msg='Inconsistent cache field ' + key, equal_nan=False)

    results = []
    for condition, ms, prediction in predictions:
        require(np.isfinite(prediction).all() and np.isfinite(measured).all(),
                'Out-of-support reference or invalid observation. No candidate may be dropped.')
        delta = prediction - nominal
        e = measured - prediction
        results.append(dict(sequence=root.name, split=split, condition=condition, shift_ms=ms,
                            n=len(e), candidate_sha256=fingerprint,
                            ideal_delta_rms_mps=rms(delta),
                            ideal_delta_abs_p95_mps=float(np.quantile(abs(delta), .95)),
                            residual_mean_mps=float(np.mean(e)),
                            residual_rmse_mps=rms(e),
                            residual_rmse_delta_mps=rms(e)-rms(reference_error),
                            residual_abs_median_mps=float(np.median(abs(e))),
                            residual_abs_p95_mps=float(np.quantile(abs(e), .95)),
                            residual_abs_gt_05_fraction=float(np.mean(abs(e) > .5))))
    return results


def run(roots, cache, output):
    protocol = json.loads(Path(__file__).with_name('boreas_protocol.json').read_text(encoding='utf8'))
    groups = {'training': protocol['training'], **protocol['evaluation']}
    expected = [(name, group) for group, names in groups.items() for name in names]
    paths = {root.name: root for root in roots}
    require(len(paths) == len(roots) == len(expected) and set(paths) == {k for k, _ in expected},
            'Pass precisely the sequence directories listed in boreas_protocol.json')
    rows = []
    for name, group in expected:
        rows.extend(evaluate(paths[name], cache, protocol, group))
        print(name, rows[-1]['n'], 'matched candidates, all conditions checked', flush=True)
    require(output.suffix == '.csv', 'CSV output required')
    output.parent.mkdir(exist_ok=True, parents=True)
    with output.open('w', encoding='utf8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=rows[0], lineterminator='\n')
        writer.writeheader()
        for row in rows:
            writer.writerow({k: format(v, '.12g') if isinstance(v, float) else v
                             for k, v in row.items()})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sequence', nargs='+', type=Path)
    parser.add_argument('--cache', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    run(args.sequence, args.cache, args.output)
