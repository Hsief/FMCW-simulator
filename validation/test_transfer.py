import unittest

import numpy as np

if __package__:
    from .transfer import effect, estimate, verdict
else:
    from transfer import effect, estimate, verdict


class Transfer(unittest.TestCase):
    def test_doppler_and_outlier(self):
        u = np.tile(np.eye(3), (20,1))
        v = np.array([3.,2.,-1.])
        d = -u@v
        np.testing.assert_allclose(estimate(u,d),[v,v],rtol=0,atol=1e-12)
        d[0] += 40
        plain,robust = estimate(u,d)
        self.assertAlmostEqual(plain[0],1)
        self.assertLess(abs(robust[0]-3),.01)

    def test_reject_unobservable_sweep(self):
        with self.assertRaises(ValueError):
            estimate(np.eye(3)[:2],np.ones(2))

    def test_paired_seeds_before_block_resampling(self):
        x = np.zeros((2,300,2))
        x[:,10:,0] = np.array([[4],[16]])
        x[:,:,1] = 1
        picks = np.array([[0]*30,[1]*30])
        scores, d = effect(x,picks)
        self.assertAlmostEqual(scores["delta"],1-3*np.sqrt(29/30))
        np.testing.assert_array_equal(d,[1,-2])
        with self.assertRaises(ValueError):
            effect(x[:,:299],picks)

    def test_intervals_including_zero_are_unresolved(self):
        self.assertEqual(verdict([1,2],[3,4]),"supported")
        self.assertEqual(verdict([1,2],[-1,0]),"unresolved")
        self.assertEqual(verdict([-4,-.001],[.1,1]),"contradicted")
