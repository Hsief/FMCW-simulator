"""Closed-form checks, leakage controls and deterministic residual resampling."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import numpy as np
from scipy.stats import ks_2samp, wasserstein_distance

import calibrate as c


class Calibration(unittest.TestCase):
    def setUp(self):
        self.p = json.loads(c.DEFAULT.read_text(encoding='utf8'))
        self.p.update(min_cell=3, quantiles=128, training=['A'], evaluation={'group':['B']},
                      sampling={'frames':4,'sample_per_scan':6})
        self.d = dict.fromkeys(self.p["features"], np.repeat([0.,1.,2.,3.],6))
        e = self.d["range"] - .75
        self.d.update(frame=np.repeat(np.arange(4),6), measured=e, ideal=np.zeros(24),
                      residual=e, dt=np.zeros(24), ideal_no_lever=np.zeros(24),
                      ideal_at_start=np.zeros(24), valid=np.ones(24,bool), static=np.ones(24,bool))

    def write(self, folder, seq, key):
        meta = dict(self.p["sampling"], first=0, valid_persistent=24,
                    sequence=seq, scan_manifest_sha256=key)
        (folder/(seq+".json")).write_text(json.dumps(meta),encoding="utf8")
        np.savez(folder/(seq+".npz"),**self.d)

    def test_distribution_distances_with_ties(self):
        x = np.array([-1,0,0,0,1,1,25])
        y = np.array([1,0,-4,4,0,1,-3])
        s = c.compare(x,y)
        self.assertAlmostEqual(s["w1"],wasserstein_distance(x,y))
        self.assertAlmostEqual(s["ks"],ks_2samp(x,y).statistic)

    def test_timing_gaps(self):
        v = c.time_stats(np.array([1,1,-1,-1.]),np.array([4,4,6,6]))
        self.assertEqual(v["same_frame_pair"],1.)
        self.assertEqual(v["adjacent_pairs"],0)
        self.assertIsNone(v["adjacent_frame_means"])

    def test_train_only_and_reuse_guards(self):
        with TemporaryDirectory() as root:
            f=Path(root)
            self.write(f,'A','duplicate')
            model=f/'model.npz'
            c.fit(f,self.p,model)  # B does not exist during fitting.
            self.write(f,'B','duplicate')
            with self.assertRaisesRegex(ValueError,'reused'):
                c.test_model(f,self.p,model,f/'out')
            with self.assertRaisesRegex(ValueError,'overlapping'):
                c.validate(dict(self.p,training=['B']))
            with self.assertRaisesRegex(ValueError,'changed'):
                c.test_model(f,dict(self.p,min_cell=5),model,f/'changed')
            x={k:self.d[k] for k in self.p["features"]}
            sim=c.simulate(model,x,np.zeros(24),42)
            np.testing.assert_array_equal(sim,self.d['residual'])
            np.testing.assert_array_equal(sim,c.simulate(model,x,np.zeros(24),42))

    def test_sparse_bins_and_clipping(self):
        model,curves=c.fit_curve(self.d,self.p)
        x={k:np.array([0.,400.]) for k in self.p["features"]}
        x['speed'][0]=1.e4
        cells,_,outside=c.model_bins(model,x)
        self.assertTrue(outside.all())
        self.assertEqual(c.lookup(model,cells)[0],0)
        a,b = (c.draw(model,curves,cells,i) for i in (4,4))
        for k in c.MODELS:
            np.testing.assert_array_equal(a[k],b[k])
        with self.assertRaises(ValueError):
            c.model_bins(model,dict(x,omega=np.array([np.nan,np.nan])))


if __name__=='__main__':
    unittest.main()
