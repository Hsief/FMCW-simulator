#!/usr/bin/env python3
"""
ROS2 Bag / MCAP reader skeleton. It opens a bag only; conversion/playback is not implemented.
Requires local Ubuntu / WSL2 ROS2 environment (`rosbag2_py`, `sensor_msgs_py`).
"""

import argparse
import os
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description="Convert ROS2 Bag/MCAP PointCloud2 + Imu topics for FMCW-SLAM Studio")
    parser.add_argument("--bag", required=True, help="Path to ROS2 bag directory or .mcap file")
    parser.add_argument("--lidar-topic", default="/fmcw_lidar/points")
    parser.add_argument("--imu-topic", default="/imu/data")
    parser.add_argument("--out-dir", default="./datasets/converted_ros2")
    args = parser.parse_args()

    try:
        import rosbag2_py  # type: ignore
    except ImportError:
        print(
            "[FMCW-SLAM Studio] rosbag2_py not found in current Python environment.\n"
            "Source your ROS2 setup script first (e.g. `source /opt/ros/humble/setup.bash`), then re-run.",
            file=sys.stderr,
        )
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    storage_options = rosbag2_py.StorageOptions(uri=args.bag, storage_id="mcap" if args.bag.endswith(".mcap") else "sqlite3")
    converter_options = rosbag2_py.ConverterOptions("", "")
    reader = rosbag2_py.SequentialReader()
    reader.open(storage_options, converter_options)
    print(f"Opened ROS2 bag: {args.bag}. This skeleton does not export or stream messages yet.", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
