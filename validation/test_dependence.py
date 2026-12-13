import json
import unittest

import numpy as np

if __package__:
    from .dependence import make_pairs, metrics, separations
else:
    from dependence import make_pairs, metrics, separations


def rays(deg):
    a = np.deg2rad(deg)
    return np.stack([np.cos(a), np.sin(a), np.zeros_like(a)], axis=2)


class Dependence(unittest.TestCase):
    def setUp(self):
        self.u = rays([[0, .5, 60, 60.5], [60, 60.5, 0, .5]])
        self.pairs = make_pairs(self.u)

    def test_geometry_and_time(self):
        a, b = self.pairs.groups["near"]
        np.testing.assert_array_equal(a, np.arange(8))
        np.testing.assert_array_equal(b, [1, 0, 3, 2, 5, 4, 7, 6])
        a, b = self.pairs.groups["lag1"]
        np.testing.assert_array_equal(a, np.arange(4))
        np.testing.assert_array_equal(b, [6, 7, 4, 5])
        a, b = self.pairs.groups["far"]
        self.assertGreater(a.size, 0)
        np.testing.assert_array_equal(a // 4, b // 4)
        self.assertTrue(np.all((a % 4 // 2) != (b % 4 // 2)))
        np.testing.assert_array_equal((a, b), make_pairs(self.u).groups["far"])
        t = np.array([[0, .01, .02, .03], [.12, .13, .10, .11]])
        gaps = separations(self.pairs, t)
        self.assertAlmostEqual(gaps["near_ms"], 10)
        self.assertAlmostEqual(gaps["lag1_ms"], 100)
        with self.assertRaises(ValueError):
            separations(self.pairs, t[::-1])
        # Inclusive near boundary must survive rotation of the ray set.
        for angle in (0., 20., 60.):
            pair = make_pairs(rays([[angle, angle + 1.], [angle, angle + 1.000001]]))
            np.testing.assert_array_equal(pair.groups["near"][0], [0, 1])

    def test_correlated_patches_and_extremes(self):
        # Signs repeat in each patch, swap across background and across scans.
        e = [[10, 20, -.5, -.5], [1, 2, -.5, -.5]]
        x = metrics(self.pairs, e)
        self.assertAlmostEqual(x["near_corr"], 1.)
        self.assertAlmostEqual(x["lag1_corr"], -1.)
        self.assertEqual(x["tail_rate"], .5)
        self.assertEqual(x["burst_p95"], .5)
        self.assertEqual(x["near_joint"], .5)
        self.assertEqual(x["near_conditional"], 1.)
        self.assertEqual(x["lag1_conditional"], 0.)
        self.assertEqual(x["far_joint"], 0.)
        self.assertAlmostEqual(x["p99_abs"], 19.3)
        self.assertAlmostEqual(x["p999_abs"], 19.93)
        json.dumps(x, allow_nan=False)

    def test_repeated_rays_missing_pairs_and_constant_signal(self):
        pairs = make_pairs(rays([[0, 0], [5, 5]]))
        a, b = pairs.groups["near"]
        self.assertTrue(np.all(a != b))
        x = metrics(pairs, np.zeros((2, 2)))
        self.assertEqual(x["near_n"], 4)
        self.assertEqual(x["far_n"], 0)
        self.assertEqual(x["lag1_n"], 0)
        self.assertEqual(x["near_joint"], 0.)
        self.assertIsNone(x["near_conditional"])
        self.assertIsNone(x["near_corr"])
        self.assertIsNone(x["lag1_joint"])
        json.dumps(x, allow_nan=False)

    def test_reject_bad_input(self):
        for bad in [self.u[0], self.u * 2, self.u * np.nan]:
            with self.assertRaises(ValueError):
                make_pairs(bad)
        for bad in [np.zeros(8), np.full((2, 4), np.nan)]:
            with self.assertRaises(ValueError):
                metrics(self.pairs, bad)
