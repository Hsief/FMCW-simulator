"""Tests use synthetic donor traces and no real files."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np

if __package__:
    from . import blocks, matched
else:
    import blocks
    import matched


def rays(angles):
    theta = np.radians(angles)
    return np.column_stack([np.cos(theta), np.sin(theta), np.zeros_like(theta)])


def drive(offset, profile):
    frame = np.arange(len(profile))
    return blocks._drive(rays(frame * 0.), frame, offset + frame), np.array(profile, float)


class Matched(unittest.TestCase):
    def test_windows_are_explicit_and_disjoint_from_evaluation(self):
        for extended, ids in ((False, ["28", "44"]), (True, ["28", "38", "44", "50"])):
            with patch.object(matched, "_read", return_value=drive(0, np.zeros(300))) as read:
                bank = matched.fit(Path("."), extended=extended)
                self.assertEqual([call.args[1][-2:] for call in read.call_args_list], ids)
                self.assertEqual(bank.profiles.shape, (291 * len(ids), 10))
        with self.assertRaises(ValueError):
            matched.fit(Path("."), extended="False")

    def test_reject_renamed_inputs_or_wrong_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            name = next(iter(blocks.TRAINING))
            filename = folder / (name + ".json")
            meta = dict(sequence=name, scan_manifest_sha256="wrong", frames=300, first=0,
                        sample_per_scan=1024, seed=20261213, start_fraction=.3,
                        context_scans=5, valid=300*1024)
            filename.write_text(json.dumps(meta), encoding="utf8")
            with self.assertRaisesRegex(ValueError, "donor window"):
                matched.fit(folder)
            meta["scan_manifest_sha256"] = matched.TRAINING[name]
            filename.write_text(json.dumps(meta), encoding="utf8")
            np.savez(folder / (name + ".npz"),
                     **{k: np.zeros(4) for k in ("frame", "point", "x", "y", "z", "measured")})
            with self.assertRaisesRegex(ValueError, "donor sample"):
                matched.fit(folder)

    def test_profile_shape_not_mean_and_nearest_twenty_only(self):
        # Same mean, opposite motion. An additional tied donor sorts last.
        profile = np.arange(10.)
        bank = matched._bank([drive(-100, profile[::-1])] +
                             [drive(100 * i, profile) for i in range(21)])
        f = np.arange(1000)
        u = rays(f * 0.)
        speed = np.tile(profile, 100)
        first = matched.draw(bank, u, f, speed, f * 0., 29)
        second = matched.draw(bank, u, f + 200, speed, f + 888., 29)
        x = first["residual"].reshape(-1, 10)
        np.testing.assert_array_equal(first["residual"], second["residual"])
        np.testing.assert_array_equal(x, x[:, :1] + profile)
        np.testing.assert_array_equal(np.unique(x[:, 0]), 100 * np.arange(20))
        self.assertEqual(first["missing_rate"], 0.)
        self.assertEqual(first["speed_gap"], 0.)

    def test_all_legal_starts_and_no_crossing(self):
        bank = matched._bank([drive(0, np.zeros(19)), drive(100, np.zeros(19))])
        f = np.arange(500)
        out = matched.draw(bank, rays(f * 0.), f, f * 0., f, [7, 88])
        x = out["residual"].reshape(-1, 10)
        self.assertTrue(np.all(x[:, 0] % 100 <= 9))
        np.testing.assert_array_equal(x, x[:, :1] + np.arange(10))
        self.assertTrue(np.any(x >= 100) and np.any(x < 100))

    def test_exact_cell_only_per_return_and_median_speed_gap(self):
        bank = matched._bank([drive(0, np.full(29, 3.))])
        f = np.repeat(np.arange(10), 3)
        speed = np.tile([0., 1., 30.], 10)
        speed[-2] = 4.
        fallback = np.arange(len(f)) + 500.
        u = rays(np.tile([4.9, 5., -1.], 10))
        out = matched.draw(bank, u, f, speed, fallback, 13)
        x = out["residual"].reshape(-1, 3)
        np.testing.assert_array_equal(x[:, 1:], fallback.reshape(-1, 3)[:, 1:])
        np.testing.assert_array_equal(x[:, 0], x[0, 0] + np.arange(10))
        self.assertFalse(np.shares_memory(x, fallback))
        self.assertEqual(out["missing_rate"], 2/3)
        self.assertAlmostEqual(out["speed_gap"], np.sqrt((9*4 + 1)/10))
        empty = matched.draw(bank, rays(f*0. + 10), f, speed, fallback, 13)
        self.assertEqual(empty["missing_rate"], 1.)
        np.testing.assert_array_equal(empty["residual"], fallback)

    def test_reject_bad_inputs_and_partial_trace(self):
        with self.assertRaises(ValueError):
            matched._bank([drive(0, np.zeros(28))])
        bank = matched._bank([drive(0, np.zeros(29))])
        f = np.arange(10)
        for args in ((f[:-1], f[:-1], f[:-1]), (f, -f, f), (f, f, f[:-1]),
                     (f, f, f * np.nan), (f, f * np.nan, f), (f*2, f, f)):
            with self.assertRaises(ValueError):
                matched.draw(bank, rays(args[0]*0.), *args, seed=19)
