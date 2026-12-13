"""Small independent analytic sequences for the native experiment pipeline."""
import csv
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from estimate import estimate, doppler_velocity
from evaluate import pose_scores
from kit import run
from native_io import IMU, OBS, TOF, TRUTH, POSE, clouds, rows


def write(path, schema, data):
    with path.open("w", newline="", encoding="ascii") as stream:
        writer = csv.writer(stream)
        writer.writerow(schema.split(","))
        writer.writerows(data)


def fixture(folder, drop_all=False):
    ref, obs, gt = [], [], []
    for frame in range(3):
        ref.append([frame, frame/10, frame/2, 0, 0, 0, 0, 0, 1, 5, 0, 0])
        for i, u in enumerate(np.vstack([np.eye(3), -np.eye(3)])):
            x, y, z = 10*u
            # Deliberate hole at ray 1 exercises alignment by ID after dropout.
            if i != 1 and not drop_all:
                obs.append([frame, i, i, i/100, x, y, z, 10, -u[0]*5])
            gt.append([frame, i, i, i/100, frame/10+i/100, x, y, z, 10, -u[0]*5,
                       x+frame/2+i/20, y, z+1.65, 3, 0, 0, 0, 0])
    write(folder / "obs.csv", OBS, obs)
    write(folder / "tof.csv", TOF, [r[:-1] for r in obs])
    write(folder / "truth.csv", TRUTH, gt)
    write(folder / "poses.csv", POSE, ref)
    write(folder / "imu.csv", IMU, [[i/200, 0, 0, 9.80665, 0, 0, 0] for i in range(60)])
    (folder / "config.json").write_text(json.dumps(
        {"frames": 3, "frame_period": 0.1, "sign": 1, "seed": 123,
         "p_BL": [0, 0, 1.65]}), encoding="ascii")


class NativeResearchTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory(dir=Path.cwd())
        self.addCleanup(tmp.cleanup)
        self.src = Path(tmp.name)
        self.dst = self.src / "reports"
        fixture(self.src)

    def test_end_to_end(self):
        report = run(self.src, self.dst, ablation=True, lag=2)
        for algo in ("irls", "ols"):
            scores = report["algorithms"][algo]["scores"]
            self.assertLess(scores["velocity_rmse_mps"], 1e-12)
            self.assertLess(scores["ate_rmse_m"], 1e-12)
            self.assertLess(scores["rpe_rmse_m"], 1e-12)
            self.assertEqual(scores["rpe_pairs"], 1)
        metrics = report["observations"]
        self.assertAlmostEqual(metrics["hit_retention"], 5/6)
        self.assertEqual(metrics["doppler_rmse_mps"], 0.0)
        self.assertEqual(metrics["range_rmse_m"], 0.0)
        self.assertIsNone(metrics["dynamic_points"]["recall"])
        self.assertEqual(metrics["dynamic_points"]["tn"], 15)
        self.assertEqual(metrics["irls_static_map"]["points"], 15)
        self.assertLess(metrics["irls_static_map"]["matched_hit_rmse_m"], 1e-12)
        self.assertEqual(report["imu_samples"], 60)
        self.assertEqual(len(report["inputs_sha256"]), 6)
        self.assertEqual(json.loads((self.dst / "report.json").read_text()), report)
        with self.assertRaises(FileExistsError):
            run(self.src, self.dst)

    def test_cloud_roundtrip(self):
        run(self.src, self.dst)
        p = self.dst / "clouds" / "000002"
        binary = p.with_suffix(".bin").read_bytes()
        self.assertEqual(len(binary), 32*5)
        decoded = list(struct.iter_unpack("<ffffffII", binary))
        self.assertEqual(decoded[0], (10., 0., 0., 10., -5., 0., 0, 0))
        self.assertEqual(decoded[1][-2:], (2, 2))
        self.assertAlmostEqual(decoded[1][5], 0.02, places=8)
        pcd, payload = p.with_suffix(".pcd").read_bytes().split(b"DATA binary\n")
        self.assertIn(b"TYPE F F F F F F U U", pcd)
        self.assertIn(b"POINTS 5\n", pcd)
        self.assertEqual(payload, binary)
        ply, payload = p.with_suffix(".ply").read_bytes().split(b"end_header\n")
        self.assertTrue(ply.startswith(b"ply\nformat binary_little_endian 1.0\nelement vertex 5\n"))
        self.assertEqual(payload, binary)
        with np.load(p.with_suffix(".npz"), allow_pickle=False) as archive:
            self.assertEqual(archive.files,
                             ["x", "y", "z", "range", "doppler", "dt_scan", "ray_id", "ring"])
            np.testing.assert_array_equal(archive["ray_id"], [0, 2, 3, 4, 5])
        tum = np.loadtxt(self.dst / "irls" / "estimate.tum")
        self.assertEqual(tum.shape, (3, 8))
        np.testing.assert_allclose(tum[:, 1], [0, .5, 1])
        kitti = np.loadtxt(self.dst / "reference.kitti.txt")
        self.assertEqual(kitti.shape, (3, 12))
        np.testing.assert_array_equal(kitti[-1], [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0])

    def test_no_labels_or_reference_required(self):
        # Move only observations into an isolated adapter input directory.
        bare = self.src / "observations"
        bare.mkdir()
        path = bare / "scan.csv"
        path.write_bytes((self.src / "obs.csv").read_bytes())
        self.assertFalse(estimate(path, self.dst, 3, .1)["failures"])
        with self.assertRaisesRegex(ValueError, "expected CSV header"):
            estimate(self.src / "truth.csv", bare / "invalid", 3, .1)
        with self.assertRaisesRegex(ValueError, "expected CSV header"):
            estimate(self.src / "obs.csv", bare / "leak", 3, .1, "tof")

    def test_rank_loss_and_empty_frame(self):
        fixture(self.src, drop_all=True)
        report = run(self.src, self.dst)
        self.assertEqual(report["observations"]["hit_retention"], 0)
        self.assertIsNone(report["observations"]["doppler_rmse_mps"])
        self.assertIsNone(report["algorithms"]["irls"]["scores"])
        self.assertEqual(len(report["algorithms"]["irls"]["failures"]), 3)
        self.assertFalse((self.dst / "irls" / "estimate.csv").exists())
        singular = np.ones((50, 9))
        with self.assertRaisesRegex(ValueError, "rank-deficient"):
            doppler_velocity(singular)

    def test_unmatched_and_duplicate_rays(self):
        gt = rows(self.src / "truth.csv", TRUTH)
        write(self.src / "truth.csv", TRUTH, [[int(r[0]), *r[1:]] for r in gt[1:]])
        with self.assertRaisesRegex(ValueError, "unmatched"):
            run(self.src, self.dst)
        write(self.src / "obs.csv", OBS, [[0]*9, [0]*9])
        with self.assertRaisesRegex(ValueError, "duplicate"):
            list(clouds(self.src / "obs.csv", OBS, 3))

    def test_tof_parity(self):
        different = rows(self.src / "tof.csv", TOF)
        different[2, 3] += 1e-5
        write(self.src / "tof.csv", TOF, [[int(r[0]), *r[1:]] for r in different])
        with self.assertRaisesRegex(ValueError, "paired range observations"):
            run(self.src, self.dst)

    def test_motion_outlier(self):
        scan = np.tile(rows(self.src / "obs.csv", OBS), (3, 1))
        scan[-2, 8] += 15
        robust, mask = doppler_velocity(scan)
        ols, _ = doppler_velocity(scan, robust=False)
        self.assertEqual(int(mask.sum()), 1)
        self.assertLess(np.linalg.norm(robust - [5, 0, 0]), 1e-3)
        self.assertGreater(np.linalg.norm(ols - [5, 0, 0]), .1)

    def test_relative_rotation_and_timestamps(self):
        ref = rows(self.src / "poses.csv", POSE)
        est = ref.copy()
        est[-1, 7:9] = [2**-.5, 2**-.5]
        result = pose_scores(ref, est)
        self.assertAlmostEqual(result["endpoint_error_deg"], 90.0)
        self.assertAlmostEqual(result["rpe_rmse_deg"], 90.0 / np.sqrt(2))
        est[0, 1] += 1e-6
        with self.assertRaisesRegex(ValueError, "timestamp"):
            pose_scores(ref, est)


if __name__ == "__main__":
    unittest.main()
