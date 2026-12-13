"""Optional ROS 2 Humble sqlite3 bag writer with CDR readback verification."""
import argparse
from array import array
import hashlib
import heapq
import json
from pathlib import Path
import struct

import numpy as np

from native_io import IMU, OBS, POINT, clouds, pack, rows


def timestamp(t):
    ns = round(float(t)*1_000_000_000)
    if not 0 <= ns < (2**31)*1_000_000_000:
        raise ValueError("ROS export requires nonnegative timestamps within int32 seconds")
    return ns


def write_bag(source, output):
    import rosbag2_py as bag
    from rclpy.serialization import serialize_message, deserialize_message
    from sensor_msgs.msg import PointCloud2, PointField, Imu

    if output.exists():
        raise FileExistsError(output)
    cfg = json.loads((source / "config.json").read_text(encoding="utf-8"))
    imu = rows(source / "imu.csv", IMU)
    if np.any(np.diff(imu[:, 0]) <= 0) or cfg["frame_period"] <= 0:
        raise ValueError("invalid measurement clock")
    fields = [PointField(name=k, offset=POINT.fields[k][1], count=1,
                         datatype=PointField.FLOAT32 if POINT[k].kind == "f" else PointField.UINT32)
              for k in POINT.names]

    def lidar_messages():
        for i, scan in enumerate(clouds(source / "obs.csv", OBS, cfg["frames"])):
            msg = PointCloud2()
            msg.header.frame_id = "lidar"
            msg.height, msg.width = 1, len(scan)
            msg.fields = fields
            msg.is_bigendian, msg.is_dense = False, True
            msg.point_step, msg.row_step = POINT.itemsize, POINT.itemsize * len(scan)
            msg.data = array("B", pack(scan).tobytes())
            yield timestamp(i * cfg["frame_period"]), "/fmcw/points", msg

    def imu_messages():
        for stamp, *values in imu:
            msg = Imu()
            msg.header.frame_id = "imu"
            msg.orientation_covariance[0] = -1.0  # no attitude observation
            a, w = msg.linear_acceleration, msg.angular_velocity
            a.x, a.y, a.z, w.x, w.y, w.z = map(float, values)
            yield timestamp(stamp), "/imu/data", msg

    types = {"/fmcw/points": PointCloud2, "/imu/data": Imu}
    storage = bag.StorageOptions(uri=str(output), storage_id="sqlite3")
    convert = bag.ConverterOptions("cdr", "cdr")
    writer = bag.SequentialWriter()
    writer.open(storage, convert)
    expected = {topic: hashlib.sha256() for topic in types}
    actual = {topic: hashlib.sha256() for topic in types}
    for topic, cls in types.items():
        writer.create_topic(bag.TopicMetadata(name=topic, type="sensor_msgs/msg/" + cls.__name__,
                                              serialization_format="cdr"))
    for stamp, topic, msg in heapq.merge(lidar_messages(), imu_messages(), key=lambda x: x[0]):
        msg.header.stamp.sec, msg.header.stamp.nanosec = divmod(stamp, 1_000_000_000)
        data = serialize_message(msg)
        expected[topic].update(struct.pack("<qQ", stamp, len(data)) + data)
        writer.write(topic, data, stamp)
    del writer  # Humble finalizes metadata on destruction
    reader = bag.SequentialReader()
    reader.open(storage, convert)
    counts = {topic: 0 for topic in types}
    while reader.has_next():
        topic, data, stamp = reader.read_next()
        msg = deserialize_message(data, types[topic])
        if msg.header.stamp.sec * 1_000_000_000 + msg.header.stamp.nanosec != stamp:
            raise ValueError("bag/header timestamp mismatch")
        actual[topic].update(struct.pack("<qQ", stamp, len(data)) + data)
        counts[topic] += 1
    if (counts != {"/fmcw/points": cfg["frames"], "/imu/data": len(imu)}
            or any(actual[k].digest() != expected[k].digest() for k in types)):
        raise ValueError("bag message counts or serialized payloads changed on readback")
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(write_bag(args.source, args.output)))
    except ImportError as exc:
        parser.error(f"source a ROS 2 Humble installation with rosbag2_py and sensor_msgs ({exc})")
