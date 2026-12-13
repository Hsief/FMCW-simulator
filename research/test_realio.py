"""Synthetic decision tests for the offline Boreas-RT adapter, no dataset required."""
import tempfile
import unittest
from pathlib import Path

import numpy as np

from realio import AEVA, POSE, decode, extract, interpolate, optical_twist, project


def fixture(root):
    """Identity lever, 1 m/s east. Last point moves with the scanner."""
    for folder in ('applanix', 'calib', 'aeva'):
        (root / folder).mkdir(parents=True)
    for name in ('T_aeva_lidar', 'T_applanix_lidar'):
        np.savetxt(root / 'calib' / (name + '.txt'), np.eye(4))
    epoch_us = 1700000000000000
    for name, hz in (('aeva_poses', 10), ('gps_post_process', 200)):
        poses = np.zeros((2 * hz, len(POSE)))
        poses[:, 1] = np.arange(len(poses)) / hz
        poses[:, 0] = (epoch_us + 1e6 * poses[:, 1]) / (1 if hz == 10 else 1e6)
        poses[:, 4] = 1.
        np.savetxt(root / 'applanix' / (name + '.csv'), poses, delimiter=',',
                   header=','.join(POSE), comments='', fmt='%.9f')
    for i in range(20):
        raw = np.zeros(8, AEVA)
        raw['offset_ns'] = np.arange(8) * 1e7
        raw['x'] = 10 + np.arange(8) * 2 - (i * .1 + np.arange(8) * .01)
        raw['x'][-1] = 49
        raw['doppler'] = -1
        raw['reflectivity'] = 23
        raw['quality'] = 31
        raw['flags'] = np.iinfo('uint64').max
        raw.tofile(root / 'aeva' / f'{epoch_us + i * 100000}.bin')


class RealIOTest(unittest.TestCase):
    def test_raw_layout_and_units(self):
        import struct
        record = struct.pack('<8fQ', 1., 2., 3., -5., 20., 8., 14., 5e7, 2**63)
        raw = decode(record)
        self.assertEqual(raw['flags'][0], 2**63)
        self.assertEqual(raw['quality'][0], 8.)
        self.assertEqual(raw['reflectivity'][0], 14.)
        self.assertEqual(raw['offset_ns'][0], 5e7)
        with self.assertRaises(ValueError):
            decode(record[:-1])
        with self.assertRaises(ValueError):
            decode(struct.pack('<8fQ', 1., 2., 3., 4., 5., 6., 7., .05, 1))

    def test_enu_angles_extrinsics_and_moving_lever(self):
        rows = np.zeros((1, len(POSE)))
        rows[0, 4] = 4.
        rows[0, 9] = np.pi / 2
        rows[0, 10:13] = [2., .5, .25]  # stored wz, wy, wx
        t = np.eye(4)
        t[:3, :3] = [[0., -1., 0.], [1., 0., 0.], [0., 0., 1.]]
        t[0, 3] = 3.
        v, w, lever = optical_twist(rows, t)
        np.testing.assert_allclose(lever, [[6., 0., -1.5]], atol=1e-12)
        np.testing.assert_allclose(v, [[10., 0., -1.5]], atol=1e-12)
        np.testing.assert_allclose(w, [[.5, -.25, 2.]], atol=1e-12)
        self.assertAlmostEqual(project(np.array([[7., 0., 0.]]), v)[0], -10.)

    def test_reference_support(self):
        val = interpolate([0., .1], np.array([[0.], [2.]]), [-.01, 0., .025, .1, .11])
        np.testing.assert_allclose(val[:, 0], [np.nan, 0., .5, 2., np.nan])
        self.assertTrue(np.isnan(project(np.zeros((1, 3)), np.ones((1, 3)))[0]))

    def test_timing_geometry_independent_of_doppler_and_replay(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, out = Path(tmp) / 'scan', Path(tmp) / 'out'
            fixture(root)
            def run():
                meta = extract(root, out, frames=4, points=8)
                with np.load(out / 'scan.npz') as data:
                    return meta, dict(data)
            meta, first = run()
            self.assertEqual(meta['valid_persistent'], 28)
            np.testing.assert_allclose(first['t'][:8], .6 + np.arange(8) * .01)
            np.testing.assert_array_equal(first['static'], first['point'] != 7)
            np.testing.assert_allclose(first['residual'], 0.)
            meta2, second = run()
            self.assertEqual(meta, meta2)
            for key in first:
                np.testing.assert_array_equal(first[key], second[key])
            path = sorted((root / 'aeva').glob('*.bin'))[6]
            raw = np.fromfile(path, AEVA)
            raw['doppler'] = 103.
            raw.tofile(path)
            meta3, third = run()
            self.assertNotEqual(meta['scan_manifest_sha256'], meta3['scan_manifest_sha256'])
            np.testing.assert_array_equal(first['static'], third['static'])
            np.testing.assert_allclose(third['residual'][:8], 104.)
            path.unlink()
            with self.assertRaisesRegex(ValueError, 'Unmatched'):
                run()


if __name__ == '__main__':
    unittest.main()
