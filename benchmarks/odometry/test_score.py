"""Known trajectory, initial transform, altitude and timing checks."""
from pathlib import Path
import tempfile
import unittest
import numpy as np
from scipy.spatial.transform import Rotation
from run import reference, score, track


class TestScore(unittest.TestCase):
    def setUp(self):
        self.root=tempfile.TemporaryDirectory()
        self.addCleanup(self.root.cleanup)
        self.path=Path(self.root.name)/'track.csv'
        self.est=self.path.with_suffix('.tum')
        track('tunnel',self.path)
        self.t=np.arange(7,2150)*.1-.00055
        self.r=reference(self.path,self.t)[:,1:9]

    def run_score(self, poses):
        np.savetxt(self.est,poses)
        return score(self.path,self.est,2149)[0]

    def test_rigid_origin(self):
        p=self.r.copy()
        R=Rotation.from_rotvec([.5,-.1,.2])
        p[:,1:4]=R.apply(p[:,1:4])+[100.,-90.,87.]
        p[:,4:]=(R*Rotation.from_quat(p[:,4:])).as_quat()
        m=self.run_score(p)
        self.assertLess(m['ate_rmse_m'],1e-9)
        self.assertLess(m['rpe10_deg'],1e-9)
        self.assertGreater(m['path_m'],1000)

    def test_height_and_drift(self):
        p=self.r.copy()
        p[:,3]+=self.t-self.t[0]
        m=self.run_score(p)
        self.assertAlmostEqual(m['rpe_rmse_m'],1.)
        self.assertAlmostEqual(m['rpe10_m'],10.)
        self.assertLess(m['horizontal_m'],1e-9)
        self.assertAlmostEqual(m['vertical_m'],m['ate_rmse_m'])
        self.assertTrue(m['severe_drift'])

    def test_reject_missing_or_invalid(self):
        for bad in (self.r[:-1],self.r[25:],np.delete(self.r,777,axis=0)):
            with self.assertRaises(ValueError):
                self.run_score(bad)
        self.r[13,4]=np.nan
        with self.assertRaises(ValueError):
            self.run_score(self.r)


if __name__=='__main__':
    unittest.main()
