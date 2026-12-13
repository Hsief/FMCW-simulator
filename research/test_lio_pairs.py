"""Check the scoring boundary with known poses, independently of ROS."""
import tempfile
import unittest
from pathlib import Path

import numpy as np

from kit import digest, save
from paired_lio import compare


class PairedScores(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        native = self.root / "native-data-ideal"
        native.mkdir()
        save(native/"config.json", dict(scene="street", frames=200, columns=180, rate=10,
             imu_hz=200, level=0, dropout=0, correlation=0, **{"doppler-sigma": 0, "range-sigma": 0}))
        # A straight reference isolates time and frame handling from interpolation.
        (native/"trajectory.csv").write_text(
            "t,x,y,z,qx,qy,qz,qw\n0,0,0,0,0,0,0,1\n20,40,0,0,0,0,0,1\n")
        t = np.arange(7,200)/10
        self.poses = np.zeros((len(t),8))
        self.poses[:,0] = t
        self.poses[:,1] = 2*t + 17
        self.poses[:,-1] = 1
        for arm in ("true", "false"):
            folder = self.root / "runs" / "ideal" / arm
            result = folder / "results"
            result.mkdir(parents=True)
            (folder/"messages.bin").write_bytes(b"synchronized")
            sha = digest(folder/"messages.bin")
            save(folder/"manifest.json",dict(sent_frames=199,messages_sha256=sha,sent_points=1234))
            save(result/"replay.json",dict(sent_frames=199,source_sha256=sha,init_method=2,
                                          poses=len(t),use_doppler=arm=="true"))
            self.file = result/"estimated.tum"
            np.savetxt(self.file,self.poses)

    def test_known_translation(self):
        scores = compare("street", "ideal", self.root)
        for key in ("on","off"):
            self.assertEqual(scores[key]["rpe_pairs"],183)
            self.assertLess(scores[key]["ate_rmse_m"],1e-12)
            self.assertLess(scores[key]["rpe_rmse_m"],1e-12)

    def test_sub_tick_misalignment(self):
        self.poses[52,0] += .00001
        np.savetxt(self.file,self.poses)
        with self.assertRaisesRegex(ValueError,"unpaired"):
            compare("street","ideal",self.root)

    def test_missing_frame(self):
        np.savetxt(self.file,np.delete(self.poses,45,axis=0))
        with self.assertRaisesRegex(ValueError,"incomplete"):
            compare("street","ideal",self.root)

    def test_changed_payload(self):
        (self.file.parents[1]/"messages.bin").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError,"changed input"):
            compare("street","ideal",self.root)
