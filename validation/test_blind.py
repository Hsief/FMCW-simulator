import hashlib
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .blind import export
else:
    from blind import export


class Boundary(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.src = Path(temp.name)/"sensitive-scene-777"
        self.src.mkdir()
        self.dst = Path(temp.name)/"trial"
        self.cfg = dict(schema="fmcwsim-native-v1", frames=2, rays_per_frame=3,
                        rate=10, frame_period=.1, sign=1, imu_hz=20,
                        R_BL=[[1,0,0],[0,1,0],[0,0,1]], p_BL=[0,0,1.65],
                        world="ENU", body="FLU", sensor="FLU", dt_sync=-.012,
                        scene="sensitive", trajectory="sensitive", speed_mps=5,
                        seed=777, unknown={"tag":"sensitive"})
        self.cfg["imu-offset"] = .005
        self.save()
        # Physical grid in [-.012,.188) has four ticks. Offset affects labels only.
        (self.src/"imu.csv").write_bytes(b"t,ax,ay,az,gx,gy,gz\n" + b"".join(
            (s+",0,0,9.80665,0,0,0\n").encode() for s in ("0.005","0.055","0.105","0.155")))
        for name, ext, value in [("tof.csv","",""), ("obs.csv",",doppler",",-4.75")]:
            (self.src/name).write_bytes((
                "frame,ray_id,ring,dt_scan,x,y,z,range"+ext+"\r\n"
                "1,0,1,0.01,3,4,0,5"+value+"\r\n"
                "1,2,0,0.009,0,0,-1,1"+value+"\r\n").encode())
        for name in ("trajectory.csv","poses.csv","actors.csv","truth.csv","rays.csv"):
            (self.src/name).write_bytes(b"sensitive")

    def save(self):
        (self.src/"config.json").write_text(json.dumps(self.cfg))

    def test_whitelist_and_unmodified_bytes(self):
        for sensor, csv in [("tof","tof.csv"),("fmcw","obs.csv")]:
            path = self.dst/sensor
            m = export(self.src, path, sensor)
            self.assertEqual(set(p.name for p in path.iterdir()), {"manifest.json","config.json","imu.csv",csv})
            self.assertEqual((m["points"],m["imu_samples"]), (2,4))
            self.assertEqual(set(m["sha256"]), {"config.json","imu.csv",csv})
            for name, expected in m["sha256"].items():
                raw = (path/name).read_bytes()
                self.assertEqual(hashlib.sha256(raw).hexdigest(), expected)
                if name != "config.json":
                    self.assertEqual(raw,(self.src/name).read_bytes())
            public = json.loads((path/"config.json").read_text())
            self.assertEqual(set(public), {"schema","world","body","sensor","frames","frame_period",
                             "rate","imu_hz","R_BL","p_BL"} | ({"sign"} if sensor == "fmcw" else set()))
            self.assertNotIn("sensitive",json.dumps([m,public]))

    def test_refuse_invalid_data_and_no_partial_publish(self):
        for name, old, new in [
            ("obs.csv",b"doppler",b"doppler,object_id"), ("tof.csv",b"range",b"range,doppler"),
            ("tof.csv",b"0.01",b"0.1"), ("obs.csv",b"-4.75",b"NaN"),
            ("obs.csv",b"-4.75",b"1e500"), ("obs.csv",b"1,2,0",b"1,0,0"),
            ("tof.csv",b"1,2,0",b"1,3,0"), ("tof.csv",b"3,4,0",b"3,5,0"),
            ("imu.csv",b"0.055",b"0.0551"), ("imu.csv",b"0.105",b"0.055"),
            ("imu.csv",b"0.155,0,0,9.80665,0,0,0\n",b""),
        ]:
            f = self.src/name
            original = f.read_bytes()
            f.write_bytes(original.replace(old,new))
            with self.subTest(name=name,new=new), self.assertRaises(ValueError):
                export(self.src,self.dst,"tof" if name=="tof.csv" else "fmcw")
            self.assertFalse(self.dst.exists())
            f.write_bytes(original)

    def test_config_rejects_disguised_private_payload(self):
        for key, bad in [("frames",True), ("p_BL",[1,2,"sensitive"]),
                         ("R_BL",[[1,0,0],[0,1,0],[0,0,-1]]), ("sign",0)]:
            saved = self.cfg[key]
            self.cfg[key] = bad
            self.save()
            with self.assertRaises(ValueError):
                export(self.src,self.dst,"fmcw")
            self.cfg[key] = saved

    def test_no_alias_or_overwrite(self):
        self.dst.mkdir()
        for path in [self.src, self.src/"child", self.dst]:
            with self.assertRaises((ValueError,FileExistsError)):
                export(self.src,path,"tof")
        if os.name == "posix":
            link = self.dst/"linked"
            link.symlink_to(self.src, target_is_directory=True)
            with self.assertRaises(ValueError):
                export(self.src,link/"child","tof")
            (self.src/"tof.csv").unlink()
            (self.src/"tof.csv").symlink_to(self.src/"obs.csv")
            with self.assertRaises(ValueError):
                export(self.src,self.dst/"out","tof")
