"""Exercise the full oracle, injector and blind export with synthetic donors."""
import json
from pathlib import Path
import shutil
import tempfile
import unittest
from unittest.mock import patch

import numpy as np

if __package__:
    from . import blocks, inject, verify
else:
    import blocks, inject, verify


class Injection(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.source, self.training = root/"ideal", root/"donors"
        self.delivery, self.audit = root/"01", root/"score"/"report.json"
        sample = Path(__file__).resolve().parents[1]/"docs"/"reliability"/"street"
        shutil.copytree(sample, self.source)
        self.training.mkdir()
        self.direction = np.array([.96, .28, 0])
        drive = blocks._drive(np.tile(self.direction, (150, 1)), np.arange(150), np.full(150, .25))
        fake = patch.object(blocks, "fit", return_value=(drive, drive))
        fake.start()
        self.addCleanup(fake.stop)

    def run_trial(self, coverage="strict"):
        return inject.inject(self.source, self.training, self.delivery, self.audit, 17, coverage)

    def test_local_keeps_other_points_and_private_metadata_out(self):
        before = {p.name: p.read_bytes() for p in self.source.iterdir()}
        report = self.run_trial("local")
        self.assertEqual(json.loads(self.audit.read_text()), report)
        self.assertEqual((report["injected"], report["ideal_outside"], report["fallback"]), (1, 2, 0))
        self.assertEqual(report["added_rms_mps"], .25)
        self.assertEqual({p.name: p.read_bytes() for p in self.source.iterdir()}, before)
        self.assertEqual({p.name for p in self.delivery.iterdir()},
                         {"config.json", "imu.csv", "manifest.json", "obs.csv"})
        self.assertEqual((self.delivery/"imu.csv").read_bytes(), before["imu.csv"])
        obs = (self.delivery/"obs.csv").read_bytes().splitlines()
        raw = before["obs.csv"].splitlines()
        self.assertEqual(obs[1].rsplit(b",", 1)[0], raw[1].rsplit(b",", 1)[0])
        self.assertEqual(obs[2:], raw[2:])
        self.assertNotIn("seed", json.loads((self.delivery/"config.json").read_text()))
        for name, digest in report["delivery"]["sha256"].items():
            self.assertEqual(verify.sha(self.delivery/name), digest)
        with self.assertRaises(FileExistsError):
            self.run_trial("local")

    def test_strict_supported_only_and_unsupported_miss(self):
        # Derive a one-beam scene from the hand-computable fixture's second ray.
        folder = self.source
        cfg = json.loads((folder/"config.json").read_text())
        cfg["rays_per_frame"] = 1
        (folder/"config.json").write_text(json.dumps(cfg))
        rays = folder/"rays.csv"
        head, _, ray, *_ = rays.read_bytes().splitlines()
        rays.write_bytes(head + b"\n" + ray + b"\n")
        for name in ("obs.csv", "tof.csv", "truth.csv"):
            path = folder/name
            h, hit, *_ = path.read_bytes().splitlines()
            path.write_bytes(h + b"\n" + hit.replace(b"0,1,1,", b"0,0,1,", 1) + b"\n")
        report = self.run_trial()
        self.assertEqual(report["changed"], 1)
        self.delivery, self.audit = folder.parent/"02", folder.parent/"02.json"
        cfg["rays_per_frame"] = 2
        (folder/"config.json").write_text(json.dumps(cfg))
        with rays.open("ab") as out:
            out.write(b"0.01,0,0,1,2\n")
        with self.assertRaisesRegex(ValueError, "unsupported emission"):
            self.run_trial()
        self.assertFalse(self.delivery.exists() or self.audit.exists())

    def test_reject_dynamic_noise_and_clock_mismatch(self):
        file = self.source/"config.json"
        cfg = json.loads(file.read_text())
        for change in ({"scene": "dynamic"}, {"level": 1}, {"doppler-sigma": .1},
                       {"dt_sync": .005}, {"rate": 5, "frame_period": .2}):
            file.write_text(json.dumps({**cfg, **change}))
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.run_trial("local")
        file.write_text(json.dumps(cfg))
        obs = self.source/"obs.csv"
        obs.write_bytes(obs.read_bytes().replace(b",-3\n", b",-2\n").replace(b",-3\r\n", b",-2\r\n"))
        with self.assertRaisesRegex(ValueError, "observed_doppler"):
            self.run_trial("local")
        self.assertFalse(self.delivery.exists() or self.audit.exists())

    def test_support_requires_both_windows_and_forward_angles(self):
        u = np.array([self.direction, [-1, 0, 0]])
        def make(n):
            return blocks._drive(np.tile(u, (n, 1)), np.repeat(np.arange(n), 2), np.ones(2*n))
        np.testing.assert_array_equal(inject.support([make(150), make(149)])[blocks.cells(u)],
                                      [False, False])
        np.testing.assert_array_equal(inject.support([make(150), make(150)])[blocks.cells(u)],
                                      [True, False])

    def test_disjoint_outputs(self):
        for dest, audit in ((self.delivery, self.delivery/"report"), (self.source/"out", self.audit),
                            (self.delivery, self.training/"report"), (self.delivery, self.delivery)):
            with self.assertRaises(ValueError):
                inject.inject(self.source, self.training, dest, audit, seed=1)
