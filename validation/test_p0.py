"""Synthetic regression checks for the decision rule and paired design."""
import unittest

import numpy as np

if __package__:
    from . import p0
else:
    import p0


class Study(unittest.TestCase):
    def test_disjoint(self):
        p0.audit_window(700, 1635)
        p0.audit_window(700, 116, .05)
        for new in (350, 710, 1634):
            with self.assertRaises(ValueError):
                p0.audit_window(700, new, .05)
        with self.assertRaises(ValueError):
            p0.audit_window(150, 25, .05)

    def test_same_sign_is_not_equivalence(self):
        a = np.full(100, -.18)
        self.assertTrue(p0.decisions(a, a+.03)["meets_margin"])
        self.assertFalse(p0.decisions(a, a+.06)["meets_margin"])
        self.assertFalse(p0.decisions(a*0, a*0)["meets_margin"])
        self.assertFalse(p0.decisions(a*.1, -a*.1)["meets_margin"])
        b = a.copy()
        b[:10] += .06
        self.assertFalse(p0.decisions(a, b)["meets_margin"])

    def test_shuffles_preserve_intended_multisets(self):
        a = np.arange(30).reshape(5, 6)
        p0.assert_marginals(a, a[:, ::-1], a[::-1])
        with self.assertRaises(AssertionError):
            p0.assert_marginals(a, a[::-1], a)
        with self.assertRaises(AssertionError):
            p0.assert_marginals(a, a, a+1)

    def test_conditional_denominators(self):
        out = p0.mean_stats([dict(q=None,r=None),dict(q=.1,r=None)])
        self.assertEqual(out["means"],dict(q=.1,r=None))
        self.assertEqual(out["defined_if_incomplete"],dict(q=1,r=0))

    def test_velocity_and_rank(self):
        u = np.eye(3)[None, :, :]
        v = np.array([[1., 2., 3.]])
        np.testing.assert_allclose(p0.score(u, -v, v), np.zeros((1,2)), atol=1e-25)
        with self.assertRaisesRegex(ValueError, "rank"):
            p0.score(u*0, -v, v)
