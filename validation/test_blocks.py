"""Synthetic donors only. No access to recorded test windows."""
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

if __package__:
    from . import blocks
else:
    import blocks


def rays(azimuth, elevation=0):
    a, e = np.broadcast_arrays(np.radians(azimuth), np.radians(elevation))
    return np.column_stack((np.cos(a)*np.cos(e), np.sin(a)*np.cos(e), np.sin(e)))


def drive(base, length=10):
    f = np.repeat(np.arange(length), 2)
    u = rays(np.tile([-2., 7.], length))
    # A simultaneous anomaly in the right cell lasts three scans.
    e = np.repeat(base + np.arange(length, dtype=float), 2)
    e[1::2] += np.where(np.isin(np.arange(length), [2, 3, 4]), 80, 1)
    return blocks._drive(u, f, e)


class Blocks(unittest.TestCase):
    def test_angular_boundaries(self):
        grid = blocks.cells(rays([-180, 180, -5, 0, 4.99, 5], [-90, 90, -2, 0, 1.99, 2]))
        np.testing.assert_array_equal(grid % 72, [0, 0, 35, 36, 36, 37])
        np.testing.assert_array_equal(grid // 72, [0, 89, 44, 45, 45, 46])

    def test_angular_cluster_and_exact_shuffle_controls(self):
        u = rays(np.tile([-1., -3., 8., 9.], 10))
        f = np.repeat(np.arange(300, 310), 4)
        result = blocks.draw([drive(0)], u, f, [17, 2026])
        x = result["block"].reshape(10, 4)
        self.assertEqual(result["fallback_rate"], 0)
        np.testing.assert_array_equal(x[:, 0], np.arange(10))
        np.testing.assert_array_equal(x[:, 1], x[:, 0])
        np.testing.assert_array_equal(x[:, 2], x[:, 3])
        np.testing.assert_array_equal(x[:, 2] > 50, [False]*2 + [True]*3 + [False]*5)
        a = result["spatial_shuffle"].reshape(10, 4)
        b = result["global_shuffle"].reshape(10, 4)
        np.testing.assert_array_equal(np.sort(a), np.sort(x))
        np.testing.assert_array_equal(np.sort(b, axis=None), np.sort(x, axis=None))
        self.assertFalse(np.array_equal(a, x))
        self.assertFalse(np.array_equal(np.sort(b), np.sort(x)))
        for value in (a, b):
            self.assertFalse(np.shares_memory(x, value))

    def test_blocks_stay_contiguous_within_drives_and_repeat(self):
        bank = [drive(0, 20), drive(1000, 20)]
        f = np.arange(303)
        u = rays(np.full(len(f), -1.))
        one = blocks.draw(bank, u, f, 43)
        two = blocks.draw(bank, u, f + 3000, 43)
        for k in one:
            np.testing.assert_array_equal(one[k], two[k])
        self.assertFalse(np.array_equal(one["block"], blocks.draw(bank, u, f, 61)["block"]))
        for start in range(0, len(f), 10):
            s = one["block"][start:start+10]
            self.assertTrue(0 <= s[0] % 1000 <= 10)
            np.testing.assert_array_equal(s, s[0] + np.arange(len(s)))

    def test_fallback_by_return_with_tie_and_azimuth_wrap(self):
        f = np.repeat(np.arange(10), 3)
        donor = blocks._drive(rays(np.tile([-2., 7., 179.], 10)), f, np.tile([1, 2, 3], 10))
        # 2° is equidistant from -2° and 7° in cell units. -179° is
        # just across the seam from 179°. Count returns, not cells.
        out = blocks.draw([donor], rays([2., 2., -179., 7.]), np.zeros(4, dtype=int), 17)
        self.assertEqual(out["fallback_rate"], .75)
        np.testing.assert_array_equal(out["block"], [1, 1, 3, 2])

    def test_missing_scans_and_nonfinite_inputs_fail_closed(self):
        bank = [drive(0)]
        for f in ([1, 0], [2, 4], [1., 2.], [-1, 0], [0]):
            with self.assertRaises(ValueError):
                blocks.draw(bank, rays([1., 2.]), f, 17)
        for u in ([[0, 0, 0]], [[0, np.nan, 0]], [[1, 1, 1]], []):
            with self.assertRaises(ValueError):
                blocks.draw(bank, u, [0], 17)
        with self.assertRaises(ValueError):
            blocks._drive(rays(np.zeros(10)), np.arange(10), np.full(10, np.nan))
        with self.assertRaises(ValueError):
            blocks.draw(bank, rays([1.]), [0], None)

    def test_fit_rejects_wrong_window_before_reading_returns(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            name = next(iter(blocks.TRAINING))
            (root / (name + ".json")).write_text(json.dumps({"sequence": "test"}), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "donor window"):
                blocks.fit(root)
