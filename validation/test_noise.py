"""Noise oracle unit checks. Pass a native binary to run the CLI cross-checks."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np

if __package__:
    from .oracle_noise import encode_velocity, imu, lidar
else:
    from oracle_noise import encode_velocity, imu, lidar

BASE = {"level": 0, "seed": 42, "range-sigma": 0, "doppler-sigma": 0, "correlation": 0,
        "range-step": 0, "doppler-step": 0, "velocity-limit": 0, "min_range": .05,
        "max_range": 300, "dropout": 0, "outliers": 0, "outlier-scale": 10,
        "accel-walk": 0, "gyro-walk": 0, "accel-sigma": 0, "gyro-sigma": 0, "imu-offset": 0}


class NoiseTests(unittest.TestCase):
    def test_ideal_range_gate(self):
        keep, r, v = lidar(BASE, [0]*4, [0, 1, 2, 3], [.04, .05, 300, 301], np.arange(4))
        np.testing.assert_array_equal(keep, [False, True, True, False])
        np.testing.assert_array_equal(r, [.04, .05, 300, 301])
        np.testing.assert_array_equal(v, np.arange(4))
        self.assertEqual(v.dtype, np.float64)

    def test_ties_and_half_open_gate(self):
        cfg = {**BASE, "level": 1, "range-step": 1., "doppler-step": 1., "velocity-limit": 3.}
        keep, r, v = lidar(cfg, [0]*6, np.arange(6), [.49, .5, 1.5, 2.5, 3., 1.],
                           [-3., -2.5, -1.5, np.nextafter(.5, 0.), 3., 4.])
        np.testing.assert_array_equal(r, [0, 1, 2, 3, 3, 1])
        np.testing.assert_array_equal(keep, [False, True, True, True, True, True])
        np.testing.assert_array_equal(v, [-3, -3, -2, 0, -3, -2])
        self.assertLess(encode_velocity(cfg, [3.-1e-9])[0], 3.)

    def test_permutation_and_perfect_anticorrelation(self):
        cfg = {**BASE, "seed": 2**64-1, "level": 1, "dropout": .5, "outliers": .3,
               "range-sigma": .1, "doppler-sigma": .1, "correlation": -1.}
        idx = np.arange(80)
        args = [idx//4, idx%4, np.full(80, 15.), np.zeros(80)]
        keep, r, v = lidar(cfg, *args)
        self.assertTrue(keep.any() and not keep.all())
        # Compare the exact rounded sums. Subtracting 15 from r again would
        # ask the range channel to recover sub-ulp increments after rounding.
        np.testing.assert_array_equal(r, 15.-v)
        index = np.random.default_rng(8).permutation(80)
        for x, y in zip((keep, r, v), lidar(cfg, *(a[index] for a in args))):
            np.testing.assert_array_equal(x[index], y)
        np.testing.assert_array_equal(args[2], np.full(80, 15.))

    def test_imu_walk_timing_and_rejection(self):
        cfg = {**BASE, "level": 1, "gyro-walk": 2., "imu-offset": .001}
        x = np.zeros((3, 3))
        stamps, a, w = imu(cfg, [0, 1, 2], x, x)
        _, _, w2 = imu(cfg, [0, 4, 8], x, x)
        np.testing.assert_array_equal(stamps, [.001, 1.001, 2.001])
        np.testing.assert_array_equal(a, x)
        np.testing.assert_array_equal(w[0], np.zeros(3))
        np.testing.assert_array_equal(w2, w*2)
        self.assertGreater(np.linalg.norm(w), 0)
        with self.assertRaises(ValueError):
            imu(cfg, [0, 1, 1], x, x)
        with self.assertRaises(ValueError):
            lidar(cfg, [0], [1.5], [2], [0])


def check_cli(binary):
    def rows(folder, name):
        return np.loadtxt(folder / (name+".csv"), delimiter=",", skiprows=1, ndmin=2)

    with tempfile.TemporaryDirectory(dir=Path.cwd()) as root:
        for i, options in enumerate([
            [],
            ["--level", "1", "--seed", str(2**64-1), "--outliers", ".15", "--dropout", ".21",
             "--correlation", "-.7", "--imu-offset", "-.002", "--gyro-sigma", ".001",
             "--gyro-walk", ".004", "--accel-sigma", ".01", "--accel-walk", ".02"],
            ["--level", "1", "--doppler-step", ".125", "--range-step", ".25",
             "--velocity-limit", "2.5", "--correlation", "1", "--outliers", ".4"],
        ]):
            path = Path(root) / str(i)
            subprocess.run([str(binary), "--scene", "dynamic", "--trajectory", "slalom",
                            "--frames", "10", "--rate", "13", "--columns", "64",
                            "--sync", ".003", "--out", str(path), *options], check=True)
            cfg = json.loads((path / "config.json").read_text())
            gt, obs = rows(path, "truth"), rows(path, "obs")
            mask, r, v = lidar(cfg, gt[:, 0], gt[:, 1], gt[:, 8], gt[:, 9])
            np.testing.assert_array_equal(gt[mask, :3], obs[:, :3])
            np.testing.assert_array_equal(r[mask].astype(np.float32), obs[:, 7])
            np.testing.assert_array_equal(encode_velocity(cfg, v[mask]), obs[:, 8])
            ref = rows(Path(root) / "0", "imu")
            t, a, g = imu(cfg, ref[:, 0], ref[:, 1:4], ref[:, 4:])
            error = np.abs(np.column_stack((t, a, g)) - rows(path, "imu"))
            np.testing.assert_allclose(error, 0., atol=1e-13, rtol=0)
            print(f"PASS case={i} observations={mask.sum()} imu={len(t)} max_imu_error={error.max():.3g}")


if __name__ == "__main__":
    if len(sys.argv) == 2 and Path(sys.argv[1]).is_file():
        check_cli(Path(sys.argv.pop()).resolve())
    unittest.main()
