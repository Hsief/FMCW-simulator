"""Independent decoding tests for the ROS 1 message wire bundle."""
import csv
import hashlib
from io import BytesIO
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from fmcw_lio import LIDAR, INERTIAL, cloud_payload, export, imu_payload, parameters
from native_io import IMU, OBS


def read(buf, fmt):
    return struct.unpack("<"+fmt, buf.read(struct.calcsize("<"+fmt)))


def text(buf):
    return buf.read(read(buf, "I")[0]).decode("ascii")


def decode_cloud(msg):
    b = BytesIO(msg)
    hdr = read(b, "III")
    frame_id = text(b)
    height, width, n = read(b, "III")
    fields = {text(b): read(b, "IBI") for _ in range(n)}
    big, step, row, length = read(b, "BIII")
    body = b.read(length)
    return hdr, frame_id, fields, (height, width, big, step, row), body, b.read()


def config():
    return {"schema": "fmcwsim-native-v1", "world": "ENU", "body": "FLU", "sensor": "FLU",
            "frames": 2, "rate": 10, "frame_period": .1, "dt_sync": .002, "sign": 1,
            "p_BL": [.1, -.5, 1.65], "R_BL": [[0,-1,0],[1,0,0],[0,0,1]]}


class WireTest(unittest.TestCase):
    def test_aeva_parser_bytes(self):
        raw = np.array([[0, 1, 2, .012345678, 3, 4, 0, 5, -3]], dtype=float)
        for sign in (1, -1):
            msg, end = cloud_payload(7, 1_020_000_000, raw, .1, sign)
            h, frame, fields, layout, payload, rest = decode_cloud(msg)
            self.assertEqual(h, (7, 1, 20_000_000))
            self.assertEqual(frame, "lidar")
            self.assertEqual(layout, (1, 1, 0, 20, 20))
            self.assertEqual(fields, {"x": (0,7,1), "y": (4,7,1), "z": (8,7,1),
                                      "velocity": (12,7,1), "time_offset_ns": (16,5,1)})
            self.assertEqual(struct.unpack("<ffffi", payload), (3, 4, 0, -3*sign, 12345678))
            self.assertEqual(rest, b"\x01")
            self.assertGreaterEqual(end, 1_032_345_678)
        raw[0, 3] = -.1
        with self.assertRaises(ValueError):
            cloud_payload(0, 0, raw, .1, 1)

    def test_imu_axes_units_and_metadata(self):
        b = BytesIO(imu_payload(1, 1_300_000_000, [0, 1, 2, 9.80665, .1, .2, .3]))
        self.assertEqual(read(b, "III"), (1,1,300_000_000))
        self.assertEqual(text(b), "imu")
        self.assertEqual(read(b, "4d"), (0,0,0,1))
        self.assertEqual(read(b, "9d")[0], -1)
        self.assertEqual(read(b, "3d"), (.1,.2,.3))
        self.assertEqual(read(b, "9d"), (0,)*9)
        self.assertEqual(read(b, "3d"), (1,2,9.80665))
        self.assertEqual(read(b, "9d"), (0,)*9)
        self.assertFalse(b.read())
        p = parameters(config())
        self.assertFalse(p["imu_preprocess"]["scaling"])
        self.assertEqual(p["common"]["R_bl"], [0,-1,0,1,0,0,0,0,1])
        self.assertEqual(p["common"]["p_bl_b"], [.1,-.5,1.65])
        with self.assertRaises(ValueError):
            parameters({**config(), "R_BL": np.diag([-1,1,1])})

    def test_observations_only_clock_and_tail_policy(self):
        with TemporaryDirectory() as root:
            path = Path(root)
            (path/"config.json").write_text(json.dumps(config()))
            (path/"obs.csv").write_text(OBS+"\n0,0,0,0.09,3,4,0,5,-3\n1,0,0,0.099,4,3,0,5,-4\n")
            (path/"imu.csv").write_text(IMU+"\n0,0,0,9.80665,0,0,0\n.195,1,0,9.80665,0,0,0\n")
            with self.assertRaisesRegex(ValueError, "reserve-tail"):
                export(path, path/"fail")
            out = path/"bundle"
            report = export(path, out, reserve_tail=True)
            self.assertEqual(report["reserved_tail"], [{"frame":1, "points":1}])
            self.assertEqual(report["sent_frames"], 1)
            self.assertEqual(report["sent_points"], 1)
            binary = (out/"messages.bin").read_bytes()
            self.assertEqual(hashlib.sha256(binary).hexdigest(), report["messages_sha256"])
            with (out/"index.csv").open(newline="") as index:
                records = list(csv.DictReader(index))
            self.assertEqual([r["topic"] for r in records], [INERTIAL, LIDAR, INERTIAL])
            self.assertEqual([int(r["stamp_ns"]) for r in records],
                             [1_000_000_000, 1_002_000_000, 1_195_000_000])
            for r in records:
                _, s, ns = struct.unpack_from("<III", binary, int(r["offset"]))
                self.assertEqual(s*1_000_000_000+ns, int(r["stamp_ns"]))
