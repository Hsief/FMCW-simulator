# FMCW-LIO observation adapter

**Entry point:** verify FMCW availability, per-point timing, actual IMU samples and nominal LiDAR–IMU extrinsics. Start with a short stationary-prefix sequence and confirm initialization. Open [the current integration guide](../integrations/README.md) for the pinned ROS 1 replay and output checks.

This adapter targets the ROS 1 Aeva reader in [IMRL/FMCW-LIO, revision 5c21d1b](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e). The references are `include/common/sensor.hpp`, `src/bithub/bithub.cpp`, `src/velocimeter/velocimeter.cpp` and the upstream vehicular Free-Init parameters. It reads only `config.json`, `obs.csv` and `imu.csv`. No ground truth, instance IDs, labels, reference velocities or injected noise parameters enter the estimator messages.

## Offline test

```sh
build/fmcw_dataset --out paired --scene street --trajectory slalom --frames 150 --columns 180 --rate 10 --level 0 --threads 2
python research/fmcw_lio.py paired wire --reserve-tail
python -m unittest discover -s research -p test_fmcw_lio.py -v
```

Use a fresh output directory. The bundle contains serialized ROS 1 message bodies in `messages.bin`, a chronological `index.csv` with byte offsets and lengths, a `manifest.json` with time origin, SHA-256 and exclusions, and a `rosparam` overlay. These files are an offline interchange format. They require neither ROS nor the upstream algorithm. The separate ROS 2 exporter uses a different point layout and transport.

| PointCloud2 field | Byte offset | ROS type | Interpretation |
| --- | ---: | --- | --- |
| x, y, z | 0, 4, 8 | FLOAT32 | Raw per-return LiDAR FLU coordinates in metres |
| velocity | 12 | FLOAT32 | m/s, negative for an approaching static surface |
| time_offset_ns | 16 | INT32 | Rounded beam offset after the scan start in ns |

Clouds have height 1 and a little-endian stride of 20 bytes. Native Doppler is multiplied by the declared sign (+1 for the standard output) to match the upstream velocity equation. The Aeva reader stores this field in its internal intensity slot and converts the signed nanosecond offset to float milliseconds. Offsets retain the source float32 timing precision. Conversion to nanoseconds cannot recover precision lost in the source.

The cloud header includes native `dt_sync` once. IMU timestamps pass through with any simulated measurement-clock errors. A common positive integer shift makes both clocks acceptable to ROS. Subtract `origin_ns` before comparing estimates with simulation time. IMU values are specific force in m/s² and angular rate in rad/s. Attitude is unavailable. The overlay uses the native row-major LiDAR-to-body rotation and translation, disables extra acceleration scaling and ground-truth display, and selects the moving-start initializer. Compare estimates at their own timestamps and reference frame after accounting for scan timing and extrinsics.

The upstream synchronizer needs an IMU sample strictly after the last point. The native scan clock is half-open, so the final scan may lack this support. By default the converter rejects that case. With `--reserve-tail`, it records the omitted trailing scans and counts, while retaining all measured IMU samples. Plan extra duration when generating data, and exclude reserved scans for **all** paired algorithms. This check uses the larger of rounded point time and the upstream float-millisecond time. It cannot guarantee initialization, convergence or delivery by the ROS subscriber.

## Optional ROS 1 processing

With ROS 1 Noetic, NumPy, the upstream node and its dependencies installed, add `--bag` when converting to a new directory. This requests real ROS message deserialization, bag writing and per-topic readback validation. A missing ROS runtime produces an explicit error. Use a running ROS master and source the official workspace in each shell.

```sh
python3 research/fmcw_lio.py paired replay --reserve-tail --bag
rosparam load "$(rospack find fmcw_lio)/config/aeva64_free_init_vehicular.yaml"
rosparam load replay/overlay.yaml
rosparam set /pose_io/dir_path "$PWD/estimated"
rosparam set /pose_io/dump true
rosrun fmcw_lio fmcw_lio
```

After subscribers connect, play `rosbag play --rate 0.25 replay/input.bag` in a second shell. Stop the node cleanly after playback and verify initialization and output coverage before scoring. The upstream launch file reloads sensor-specific parameters, so the commands load the base and overlay separately then use `rosrun`.

## Verification scope

On Windows, the 150-frame synthetic slalom above produced 149 exported scans with 412,673 measured returns and 3,000 IMU messages. Independent offline decoding matched header times, point fields, coordinates, velocity, offsets, gyroscope and accelerometer samples. The last IMU was at 14.995 s. Frame 149 with 2,764 returns was explicitly reserved. Three unit tests exercise field layout, Doppler polarity, IMU order, scan timing, parameter conversion and rejection of a missing trailing IMU. This Windows check covers conversion only. The moving-start launch example above has not been verified here.

## Verified stationary-start ROS 1 workflow

For the actual estimator run, use the [stationary initialization track](IMU_START.md) and [replay workflow](../.github/workflows/odometry-validation.yml). It uses the structured Aeva configuration, overrides initialization with method 2 and builds the pinned upstream without free initialization. The runtime receives only the observation bundle, scripts, message definitions and upstream code. Ground truth stays on the host for scoring after the process exits. The [first successful replay](https://github.com/Hsief/FMCW-simulator/actions/runs/49109320616) included real ROS 1 bag serialization and readback, topic subscription checks and two independent upstream runs. See the [paired measurements and protocol](OFFICIAL_LIO.md).
