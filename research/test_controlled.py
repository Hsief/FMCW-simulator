"""Small generated scans, independent of the native test executable."""
import tempfile
import unittest
from pathlib import Path

import numpy as np

from controlled import Pair, conditions, directions, score, spectrum, track
from native_io import OBS, TOF


def planes(axes=(0, 1, 2), v=(.8, -.3, .2)):
    xyz = []
    for axis in axes:
        for a in range(-5, 6):
            for b in range(-5, 6):
                xyz.append(np.roll([4., .12*a, .12*b], axis))
    old = np.zeros((len(xyz), 8))
    old[:, 1] = np.arange(len(xyz))
    old[:, 4:7] = xyz
    old[:, 7] = np.linalg.norm(old[:, 4:7], axis=1)
    new = old.copy()
    new[:, 0] = 1
    new[:, 3] = (new[:, 1] % 5) * .005
    new[:, 4:7] -= (new[:, 3] + .1)[:, None] * v
    new[:, 7] = np.linalg.norm(new[:, 4:7], axis=1)
    d = -directions(new[:, 4:7]) @ v
    return old, new, d


class ControlledTest(unittest.TestCase):
    def test_observable_and_time(self):
        p, q, d = planes()
        pair = Pair(p, q, .1)
        for channel in [None, d]:
            velocity, rank = pair.estimate(channel)
            self.assertEqual(rank, 3)
            np.testing.assert_allclose(velocity, [.8, -.3, .2], atol=1e-12, rtol=0)
        q[0, 3] = .1
        with self.assertRaises(ValueError):
            Pair(p, q, .1)

    def test_single_wall_ambiguity(self):
        p, q, d = planes((1,), (1., 0, 0))
        pair = Pair(p, q, .1)
        off, rank = pair.estimate()
        self.assertEqual(rank, 1)
        np.testing.assert_allclose(off, 0, atol=1e-12)
        self.assertTrue(np.isinf(spectrum(pair.initial[0])[3]))
        on, rank = pair.estimate(d)
        self.assertEqual(rank, 3)
        np.testing.assert_allclose(on, [1., 0, 0], atol=1e-12)
        wrong, _ = pair.estimate(-d)
        self.assertLess(wrong[0], -.99)

    def test_pairing_and_randomness(self):
        p, q, d = planes()
        pristine = d.copy()
        pair = Pair(p, q, .1)
        cases = {k: (z, mask) for k, z, mask in conditions(pair, d, 43, 1)}
        self.assertEqual(cases['geometry'], (None, None))
        np.testing.assert_array_equal(d, pristine)
        z = cases['sigma_0.1'][0] - d
        np.testing.assert_allclose(cases['sigma_0.5'][0] - d, 5*z, atol=1e-14)
        self.assertEqual(len(cases['wide_matched'][1]), len(cases['lateral_only'][1]))
        self.assertTrue(np.all(np.abs(pair.u[cases['lateral_only'][1], 0]) <= np.sin(np.radians(6))))
        for key, x, mask in conditions(pair, d, 43, 1):
            np.testing.assert_array_equal(cases[key][0], x)
            np.testing.assert_array_equal(cases[key][1], mask)

    def test_mismatch_and_scoring_contract(self):
        p, q, d = planes()
        with tempfile.TemporaryDirectory() as tmp:
            tof, obs = Path(tmp) / 'tof.csv', Path(tmp) / 'obs.csv'
            data = np.vstack([p, q])
            np.savetxt(tof, data, delimiter=',', header=TOF, comments='',
                       fmt=['%d', '%d', '%d'] + ['%.17g']*5)
            data[-1, 3] += .0001
            np.savetxt(obs, np.column_stack([data, np.r_[d, d]]), delimiter=',',
                       header=OBS, comments='', fmt=['%d', '%d', '%d'] + ['%.17g']*6)
            with self.assertRaisesRegex(ValueError, 'mismatch'):
                track(tof, obs, 2, 17)
        poses = np.zeros((3, 12))
        poses[:, 8] = 1
        poses[:, 1] = [0, .1, .2]
        poses[:, 2] = [0, .1, .2]
        metrics = score(poses, [[0,0,0], [0,0,0]])
        np.testing.assert_allclose(metrics[:3], [1., np.sqrt(.05/3), .2])
        self.assertIsNone(metrics[3])
        poses[2, 8] = .99
        with self.assertRaises(ValueError):
            score(poses, [[0,0,0], [0,0,0]])

    def test_rpe_uses_all_one_second_pairs(self):
        poses = np.zeros((13, 12))
        poses[:, 8] = 1
        poses[:, 1] = poses[:, 2] = np.arange(13)*.1
        velocities = np.zeros((12, 3))
        velocities[0, 0] = 10.
        # Only the first of the three one-second intervals sees the initial jump.
        self.assertAlmostEqual(score(poses, velocities)[3], np.sqrt(2/3))


if __name__ == '__main__':
    unittest.main()
