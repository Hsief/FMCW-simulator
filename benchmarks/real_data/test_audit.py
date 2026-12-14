"""Data-free regression tests for the sensitivity and frame checks."""
import csv
import tempfile
import unittest
from pathlib import Path

import numpy as np

if __package__:
    from . import check, reference, sensitivity
else:
    import check
    import reference
    import sensitivity


class AuditTests(unittest.TestCase):
    def test_rotation(self):
        # Positive heading rotates east into sensor y under the provider convention.
        state = np.zeros((3, 13))
        state[:, 7:10] = np.eye(3) * (np.pi / 2)
        state[:, 4:7] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]]
        np.testing.assert_allclose(reference.sensor_velocity(state), [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
                                   atol=1e-14, rtol=0.)

    def test_linear_clock(self):
        stamps = np.array([0., .005, .010])
        velocity = np.column_stack((2*stamps, np.ones(3)))
        t = np.array([0., .004, .010])
        np.testing.assert_allclose(reference.bracket(stamps, velocity, t), [[0, 1], [.008, 1], [.02, 1]])
        with self.assertRaises(ValueError):
            reference.bracket(stamps, velocity, np.array([-.0001]))

    def test_direct_block_gather(self):
        # Compare grouped arithmetic to an explicit draw of all 300 frames.
        rng = np.random.default_rng(28)
        errors = rng.exponential(size=(5, 300, 2))
        for size in sensitivity.LENGTHS:
            n = 300 // size
            ids = rng.integers(0, n, size=(sensitivity.REPLICATES, n))
            observed = sensitivity.deltas(errors, size, ids)
            for pick in (0, 1, 19, 999, 1999):
                frames = (ids[pick, :, None] * size + np.arange(size)).ravel()
                expected = np.sqrt(errors[:, frames].mean(axis=1))
                self.assertAlmostEqual(observed[pick], (expected[:,1] - expected[:,0]).mean(), places=13)

    def test_margin_and_sign(self):
        self.assertEqual(sensitivity.classify([-1, -.1], [-.9, -.1], [-.05, .05]), ("supported", True))
        self.assertEqual(sensitivity.classify([-1, -.1], [-.9, -.1], [-.05, .05001]), ("supported", False))
        self.assertEqual(sensitivity.classify([-1, 0], [-.9, -.1], [-.01, .01]), ("unresolved", False))
        self.assertEqual(sensitivity.classify([-1, -.1], [.1, .9], [-.01, .01]), ("contradicted", False))

    def test_duplicate_result(self):
        with tempfile.TemporaryDirectory() as work:
            path = Path(work)
            with (path / "rows.csv").open("w", newline="", encoding="utf8") as stream:
                csv.writer(stream).writerows([["a", "b"], [3, 7], [3, 7]])
            with self.assertRaises(ValueError):
                check.read(path, "rows.csv", ("a", "b"))


if __name__ == "__main__":
    unittest.main()
