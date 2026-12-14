"""Adapter and scoring invariants, independent of optional registration bindings."""
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import numpy as np
from scipy.linalg import expm
from scipy.spatial.transform import Rotation

from evaluate import pose_scores
from external_odometry import (body_trajectory, deskew_start, estimate, in_first_body,
                               pose_table, rigid, run)
from native_io import POSE, TOF


class ExternalOdometryTests(unittest.TestCase):
    def test_causal_deskew_screw_motion(self):
        xyz = np.array([[5., 2., -3.], [-2., .4, 1.], [4., 5., .8]])
        offsets = np.array([0., .475, .99])
        for omega in [0., 1e-9, .3]:
            twist = np.array([[0., -.2, .1, 0.], [.2, 0., .4, 0.],
                              [-.1, -.4, 0., 0.], [0., 0., 0., 0.]])*omega
            twist[:3, 3] = [.6, -.3, .1]
            expected = [(expm(t*twist) @ np.r_[p, 1.])[:3] for t, p in zip(offsets, xyz)]
            np.testing.assert_allclose(deskew_start(xyz, offsets, expm(twist)), expected,
                                       rtol=0, atol=1e-12)

    def test_mount_with_rotation_and_nonzero_initial_pose(self):
        body = np.tile(np.eye(4), (5, 1, 1))
        body[:, :3, :3] = Rotation.from_euler("xyz", [[.15, .1*i, .9*i] for i in range(5)]).as_matrix()
        body[:, :3, 3] = [[i+4., 2., i*i-5.] for i in range(5)]
        mount = np.eye(4)
        mount[:3, :3] = Rotation.from_rotvec([1.5, -.2, .7]).as_matrix()
        mount[:3, 3] = [1., 0., 2.]
        estimate_body = body_trajectory(body @ mount, mount, .1)
        ref = in_first_body(pose_table(body, .1))
        scores = pose_scores(ref, estimate_body, lag=2)
        for metric in ("ate_rmse_m", "orientation_rmse_deg", "velocity_rmse_mps",
                       "rpe_rmse_m", "rpe_rmse_deg"):
            self.assertLess(scores[metric], 1e-11)
        self.assertEqual(scores["rpe_pairs"], 3)

    def test_measurement_only_previous_increment(self):
        class Spy:
            def __init__(self):
                self.frames = []

            def register(self, points, offsets, _delta):
                self.frames.append(points)
                tf = np.eye(4)
                tf[0, 3] = len(self.frames)-1
                return tf

        with TemporaryDirectory(dir=Path.cwd()) as tmp:
            file = Path(tmp)/"tof.csv"
            with file.open("w", newline="") as f:
                writer = csv.writer(f)
                writer.writerow(TOF.split(","))
                for i in range(3):
                    for j in range(12):
                        writer.writerow([i, j, 0, .05, 10, 0, 0, 10])
            spy = Spy()
            poses, _ = estimate(file, 3, .1, spy)
            np.testing.assert_array_equal(poses[:, 0, 3], [0, 1, 2])
            np.testing.assert_array_equal([frame[0, 0] for frame in spy.frames], [10, 10, 10.5])
            with self.assertRaisesRegex(ValueError, "frame 3"):
                estimate(file, 4, .1, Spy())

    def test_reject_nonrigid_estimates(self):
        for first in [0, -1, 2, np.nan]:
            with self.assertRaisesRegex(ValueError, "non-rigid"):
                rigid(np.diag([first, 1, 1, 1]))

    def test_score_failed_run_without_silently_truncating(self):
        class EmptyScan:
            info = {"library": "test"}

        with TemporaryDirectory(dir=Path.cwd()) as tmp:
            source = Path(tmp)
            (source / "config.json").write_text(json.dumps({
                "frames": 2, "frame_period": .1, "R_BL": np.eye(3).tolist(), "p_BL": [0, 0, 0]
            }), encoding="utf8")
            (source / "tof.csv").write_text(TOF+"\n", encoding="utf8")
            poses = np.tile(np.eye(4), (2, 1, 1))
            poses[1, 0, 3] = 2
            np.savetxt(source / "poses.csv", pose_table(poses, .1), delimiter=",",
                       header=POSE, comments="")
            with patch("external_odometry.Kiss", return_value=EmptyScan()):
                result = run(source, source/"out", ["kiss"], lag=1)
            self.assertEqual(result["failed_runs"], 1)
            self.assertEqual(result["reference_path_m"], 2)
            self.assertIsNone(result["algorithms"]["kiss"]["scores"])
            self.assertIn("frame 0", result["algorithms"]["kiss"]["error"])


if __name__ == "__main__":
    unittest.main()
