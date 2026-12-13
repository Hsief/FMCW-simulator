"""Python 3.11+ with NumPy and SciPy. No compiled simulator required."""
from pathlib import Path
import sys
import unittest

import numpy as np
from scipy.spatial.transform import Rotation

sys.path.insert(0, str(Path(__file__).resolve().parent))
import run as g


class LocalGeometry(unittest.TestCase):
    def test_bounded_faces_and_chord(self):
        p = [[0., 4., 0.], [0., -5.5, 2.], [0., 5.5, 1.]]
        k = 4
        a = np.arange(k, k+2)*np.pi/24
        chord = np.column_stack((np.zeros(2), 5.5*np.cos(a), 2.8+3.4*np.sin(a)))
        p.append(chord.mean(axis=0))
        n = g.normals("tunnel", np.array(p), np.array([1, 2, 2, 3]))
        np.testing.assert_array_equal(n[:3], np.eye(3)[[2, 1, 1]])
        self.assertAlmostEqual(n[3] @ (chord[1]-chord[0]), 0., places=14)
        np.testing.assert_allclose(np.linalg.norm(n, axis=1), 1., rtol=0, atol=1e-14)
        b = np.array([[-312, -6.5, .9], [-311, -7.6, .9], [-311, -6.5, 9.7]])
        np.testing.assert_array_equal(g.normals("street", b, np.full(3, 10)), np.eye(3))
        for bad in [[-312., -7.6, .9], [-312., -50., .9]]:
            with self.assertRaises(ValueError):
                g.normals("street", np.array([bad]), np.array([10]))

    def test_crown_is_incident_on_both_facets(self):
        crown = np.array([[0., 0., 6.2]])
        a, b = [g.normals("tunnel", crown, np.array([3]), k)[0] for k in (11, 12)]
        self.assertGreater(a[1], 0)
        self.assertAlmostEqual(a[1], -b[1])
        self.assertAlmostEqual(a[2], b[2])
        with self.assertRaises(ValueError):
            g.normals("tunnel", crown, np.array([3]), 10)

    def test_linearization(self):
        rng = np.random.default_rng(317)
        q = rng.normal(size=(24, 3)) * 10.
        n = rng.normal(size=(24, 3))
        n /= np.linalg.norm(n, axis=1)[:, None]
        h = 1e-5
        for scale in g.SCALES:
            def residual(step):
                rot = Rotation.from_rotvec(step[3:]/scale)
                return ((rot.apply(q)+step[:3]-q)*n).sum(axis=1)
            numerical = np.column_stack([(residual(step)-residual(-step))/(2*h)
                                         for step in np.eye(6)*h])
            np.testing.assert_allclose(g.design(q, n, scale), numerical, rtol=0, atol=1e-9)

    def test_axial_null_and_twist(self):
        rng = np.random.default_rng(43)
        n = np.eye(3)[1+np.arange(100) % 2]
        x = rng.normal(size=n.shape)
        for scale in g.SCALES:
            rank, sv, weak = g.spectrum(g.design(x, n, scale))
            self.assertEqual(rank, 5)
            self.assertEqual(sv[0], 0.)
            np.testing.assert_allclose(weak, [1, 0, 0, 0, 0, 0], atol=1e-14)
        self.assertEqual(g.instantaneous_check(np.eye(3))["rank_twist"], 3)
        self.assertEqual(g.spectrum(n)[0], 2)

    def test_angular_crops(self):
        crops = g.views(np.arange(2880))
        self.assertEqual({k: int(v.sum()) for k, v in crops.items()},
                         {"full": 2880, "forward60": 496, "side8": 160, "horizontal2": 360})


if __name__ == "__main__":
    unittest.main()
