"""Hand-computed checks, runnable with python -m unittest validation.test_scene."""
import math
import unittest

import numpy as np

if __package__:
    from .oracle_scene import first_hit
else:
    from oracle_scene import first_hit


class SceneTests(unittest.TestCase):
    def check(self, scene, rows):
        t, p, d, ranges, ids, vx = zip(*rows)
        r, labels, velocity = first_hit(scene, 50, 10, t, p, d)
        np.testing.assert_allclose(r, ranges, rtol=0, atol=1e-12)
        np.testing.assert_array_equal(labels, ids)
        np.testing.assert_array_equal(velocity[:, 0], vx)
        np.testing.assert_array_equal(velocity[:, 1:], 0)

    def test_street_first_surface_ids_and_exit(self):
        self.check("street", [
            # Lamp ahead of the recessed building and a positive-row facade.
            (0, [0, 0, 1.65], [0, -1, 0], 3.875, 75, 0),
            (0, [5, 0, 1.65], [0, 1, 0], 7.2, 191, 0),
            (0, [16, 0, .5], [0, -1, 0], 1.72, 78, 0),
            (0, [16, -2.5, .5], [0, 1, 0], .78, 78, 0),
            # Entry face is below the near gate. The exit is still visible.
            (0, [16, -1.70, .5], [0, -1, 0], 1.73, 78, 0),
            # Raised walk. From below, its base coincides with ground ID 1.
            (0, [1, -5, 1], [0, 0, -1], .85, 4, 0),
            (0, [1, -5, -1], [0, 0, 1], 1., 1, 0),
            (0, [1, 0, 1], [0, 0, 1], np.inf, 0, 0),
        ])

    def test_dynamic_emission_time_and_occlusion(self):
        # The actor heading toward -X presents a different roof overhang.
        self.check("dynamic", [
            (0, [0, 3.5, 1.3], [1, 0, 0], 14.55, 1000000, -4),
            (.025, [0, 3.5, 1.3], [1, 0, 0], 14.45, 1000000, -4),
            (0, [0, 0, 1.3], [1, 0, 0], 9.65, 1000001, 5.8),
            (.025, [0, 0, 1.3], [1, 0, 0], 9.795, 1000001, 5.8),
            (0, [0, 0, .5], [1, 0, 0], 8.75, 1000001, 5.8),
            (0, [0, 0, 1.7], [1, 0, 0], np.inf, 0, 0),
            (0, [16, 0, .5], [0, 1, 0], 2.6, 1000000, -4),
        ])

    def test_tunnel_chords_not_smooth_ellipse(self):
        # A ray to a facet midpoint must intersect the chord exactly.
        y = 2.75 * math.sin(math.pi/24)
        z = 1.7 * (1 + math.cos(math.pi/24))
        radius = math.hypot(y, z)
        self.check("tunnel", [
            (0, [0, 0, 2.8], [0, y/radius, z/radius], radius, 3, 0),
            (0, [0, 0, 1.65], [0, 0, 1], 4.55, 3, 0),
            (0, [0, 0, 1.65], [0, -1, 0], 5.5, 2, 0),
            (0, [0, 0, 2.8], [0, 1, 0], 5.5, 2, 0),
            (0, [0, 0, 1.65], [1, 0, 0], np.inf, 0, 0),
        ])

    def test_limits_and_no_end_caps(self):
        self.check("tunnel", [
            (0, [0, 8, .05], [0, 0, -1], .05, 1, 0),
            (0, [0, 8, .049], [0, 0, -1], np.inf, 0, 0),
            (0, [0, 8, 300], [0, 0, -1], 300, 1, 0),
            (0, [0, 8, 301], [0, 0, -1], np.inf, 0, 0),
            (0, [336, 0, 1.65], [0, -1, 0], np.inf, 0, 0),
        ])

    def test_array_contract(self):
        o = np.zeros((0, 3))
        r, ids, v = first_hit("street", 50, 10, [], o, o)
        self.assertEqual((r.size, ids.size, v.shape), (0, 0, (0, 3)))
        with self.assertRaises(ValueError):
            first_hit("street", 50, 10, [0], [[0, 0, 1]], [[0, 0, -2]])
        with self.assertRaises(ValueError):
            first_hit("street", 50, 10, [math.nan], [[0, 0, 1]], [[0, 0, -1]])
        with self.assertRaises(ValueError):
            first_hit("site_mesh", 50, 10, [], o, o)


if __name__ == "__main__":
    unittest.main()
