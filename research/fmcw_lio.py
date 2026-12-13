"""Native observations to ROS 1 wire messages for IMRL/FMCW-LIO (Aeva parser).

The offline bundle is not a bag. --bag additionally requires sourced ROS 1.
"""
import argparse
import csv
import hashlib
import heapq
import io
import json
from pathlib import Path
import struct

import numpy as np

from native_io import IMU, OBS, clouds, rows

LIDAR = "/aeva/AeriesII/point_cloud_frame"
INERTIAL = "/imu/data"
NS = 1_000_000_000
POINT = np.dtype([(key, "<f4") for key in ("x", "y", "z", "velocity")] +
                 [("time_offset_ns", "<i4")])


def string(s):
    b = s.encode("ascii")
    return struct.pack("<I", len(b)) + b


def header(seq, ns, frame):
    if not 0 <= ns < (1 << 32) * NS:
        raise ValueError("timestamp out of ROS 1 range")
    return struct.pack("<III", seq, *divmod(ns, NS)) + string(frame)


def cloud_payload(frame, stamp, scan, period, sign):
    """Return serialized PointCloud2 and scan end, including float parser rounding."""
    if sign not in (-1, 1) or not len(scan):
        raise ValueError("unknown Doppler sign or empty scan")
    if (not np.isfinite(scan).all() or np.any(scan[:, 3] < 0)
            or np.any(scan[:, 3] >= period)):
        raise ValueError("invalid observation or relative beam time")
    offsets = np.rint(scan[:, 3] * NS)
    if np.max(offsets) > np.iinfo(np.int32).max:
        raise ValueError("point time exceeds signed int32 ns")
    points = np.empty(len(scan), dtype=POINT)
    for name, col in zip(("x", "y", "z"), (4, 5, 6)):
        points[name] = scan[:, col]
    points["velocity"] = sign * scan[:, 8]  # canonical negative for approach
    points["time_offset_ns"] = offsets
    if any(not np.isfinite(points[name]).all() for name in POINT.names[:-1]):
        raise ValueError("nonfinite float32 payload")
    fields = b"".join(string(k) + struct.pack("<IBI", POINT.fields[k][1],
                       5 if k == "time_offset_ns" else 7, 1) for k in POINT.names)
    data = points.tobytes()
    msg = (header(frame, stamp, "lidar") + struct.pack("<III", 1, len(points), len(POINT.names))
           + fields + struct.pack("<BIII", 0, POINT.itemsize, len(data), len(data)) + data + b"\x01")
    last = int(offsets.max())
    parser_ns = int(np.ceil(float(np.float32(last)*np.float32(1e-6))*1e6))
    return msg, stamp + max(last, parser_ns)


def imu_payload(i, ns, row):
    # Imu serializes orientation, gyro, accel, each followed by its covariance.
    # Orientation is unavailable. Zero gyro/accel covariance means unknown.
    return header(i, ns, "imu") + struct.pack(
        "<37d", 0, 0, 0, 1, -1, *([0]*8), *row[4:7], *([0]*9), *row[1:4], *([0]*9))


def parameters(c):
    if (c["schema"] != "fmcwsim-native-v1" or (c["world"], c["body"], c["sensor"]) !=
            ("ENU", "FLU", "FLU") or c["sign"] not in (-1, 1)):
        raise ValueError("unsupported native convention")
    r, p = np.asarray(c["R_BL"], float), np.asarray(c["p_BL"], float)
    if (r.shape != (3, 3) or p.shape != (3,) or not np.isfinite(p).all()
            or not np.allclose(r.T@r, np.eye(3), atol=1e-10, rtol=0) or np.linalg.det(r) <= 0):
        raise ValueError("expected proper T_BL")
    if (not np.isfinite(c["dt_sync"]) or c["frames"] < 1 or not 1 <= c["rate"] <= 120
            or not abs(c["frame_period"]*c["rate"]-1) < 1e-12):
        raise ValueError("invalid scan timing")
    return {
        "common": {"topic_lidar": LIDAR, "topic_imu": INERTIAL, "use_doppler": True,
                   "time_diff_bl": 0.0, "R_bl": r.ravel().tolist(), "p_bl_b": p.tolist()},
        "imu_preprocess": {"scaling": False, "gravity_scale": 9.80665},
        "scan_preprocess": {"lidar_type": 1, "scan_end_timestamp": False, "scan_rate": float(c["rate"]),
                            "point_select_interval_lio": 1},
        "initialization": {"init_method": 3, "point_select_interval_init": 1},
        "ground_truth_io": {"display": False},
    }


def export(source, out, reserve_tail=False):
    c = json.loads((source/"config.json").read_text(encoding="utf8"))
    params = parameters(c)
    imu = rows(source/"imu.csv", IMU)
    # Shift both clocks equally. Never remove the simulated IMU clock error.
    origin_ns = max(NS, NS - round(min(float(imu[0, 0]), c["dt_sync"])*NS))
    imu_ns = [origin_ns + round(float(t)*NS) for t in imu[:, 0]]
    if any(b <= a for a, b in zip(imu_ns, imu_ns[1:])):
        raise ValueError("IMU timestamps must increase after ns conversion")
    period = c["frame_period"]
    report = {"schema": "fmcwsim-ros1-wire-v1", "origin_ns": origin_ns, "imu": len(imu),
              "input_frames": c["frames"], "sent_frames": 0, "sent_points": 0, "reserved_tail": [],
              "topics": {LIDAR: "sensor_msgs/PointCloud2", INERTIAL: "sensor_msgs/Imu"}}

    def scans():
        for i, scan in enumerate(clouds(source/"obs.csv", OBS, c["frames"])):
            stamp = origin_ns + round((i*period+c["dt_sync"])*NS)
            msg, end = cloud_payload(i, stamp, scan, period, c["sign"])
            if end >= imu_ns[-1] or report["reserved_tail"]:
                if not reserve_tail:
                    raise ValueError("FMCW-LIO requires an IMU after the final return. "
                                     "Generate extra data and use --reserve-tail.")
                report["reserved_tail"].append({"frame": i, "points": len(scan)})
                continue
            report["sent_frames"] += 1
            report["sent_points"] += len(scan)
            yield stamp, LIDAR, msg
        if not report["sent_frames"]:
            raise ValueError("no scan has a following IMU sample")

    def inertial():
        for i, ns in enumerate(imu_ns):
            yield ns, INERTIAL, imu_payload(i, ns, imu[i])

    out.mkdir(parents=True, exist_ok=False)
    digest = hashlib.sha256()
    with (out/"messages.bin").open("wb") as stream, (out/"index.csv").open("w", newline="") as index:
        writer = csv.writer(index)
        writer.writerow(["stamp_ns", "topic", "offset", "length"])
        for stamp, topic, msg in heapq.merge(inertial(), scans(), key=lambda x: x[0]):
            writer.writerow([stamp, topic, stream.tell(), len(msg)])
            digest.update(msg)
            stream.write(msg)
    report["messages_sha256"] = digest.hexdigest()
    (out/"overlay.yaml").write_text(json.dumps(params, indent=2)+"\n", encoding="utf8")
    (out/"manifest.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf8")
    return report


def write_bag(out, report):
    """Use actual ROS 1 codecs and verify payloads after bag storage."""
    import rosbag
    import rospy
    from sensor_msgs.msg import PointCloud2, Imu
    types = {LIDAR: PointCloud2, INERTIAL: Imu}
    path = out/"input.bag"
    with (out/"index.csv").open(newline="") as index, (out/"messages.bin").open("rb") as data, \
            rosbag.Bag(str(path), "w") as bag:
        for row in csv.DictReader(index):
            if data.tell() != int(row["offset"]):
                raise ValueError("unexpected message offset")
            topic = row["topic"]
            msg = types[topic]().deserialize(data.read(int(row["length"])))
            stamp = rospy.Time(*divmod(int(row["stamp_ns"]), NS))
            if msg.header.stamp != stamp:
                raise ValueError("header/index time mismatch")
            bag.write(topic, msg, stamp)
    # Compare each topic in order. Equal-time connections can be read in either order.
    with rosbag.Bag(str(path), "r") as bag:
        for topic in types:
            saved = iter(bag.read_messages(topics=[topic]))
            with (out/"index.csv").open(newline="") as index, (out/"messages.bin").open("rb") as data:
                for row in csv.DictReader(index):
                    if row["topic"] != topic:
                        continue
                    _, msg, stamp = next(saved)
                    buf = io.BytesIO()
                    msg.serialize(buf)
                    data.seek(int(row["offset"]))
                    if stamp.to_nsec() != int(row["stamp_ns"]) or buf.getvalue() != data.read(int(row["length"])):
                        raise ValueError("ROS 1 payload changed on readback")
                if next(saved, None) is not None:
                    raise ValueError("unexpected extra ROS 1 message")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("out", type=Path)
    cli.add_argument("--reserve-tail", action="store_true")
    cli.add_argument("--bag", action="store_true", help="also write and verify input.bag on ROS 1")
    args = cli.parse_args()
    result = export(args.source, args.out, args.reserve_tail)
    if args.bag:
        try:
            write_bag(args.out, result)
        except ImportError as error:
            cli.error(f"Offline bundle saved. Source ROS 1 with rosbag and sensor_msgs ({error})")
    print(json.dumps(result))
