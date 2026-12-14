# API & Wire Protocol Reference

[Documentation](README.en.md) · [Working adapters and examples](algorithm-integration.md) · [Native measurement contract](SPEC_CONTRACT.md)

This reference describes the **local browser bridge and its worker protocol**. It does not describe the native observation record, a ROS message layout, or the full portable JSON archive. For a first external run, use an existing adapter before implementing the binary protocol.

## Coordinate Frame & Units

- **Coordinate System:** **ROS REP-103** right-handed metric frame:
  - `+X` = Forward (or East in global world coordinates)
  - `+Y` = Left (or North)
  - `+Z` = Up
- **Units:** Meters (`m`), Seconds (`s`), Radians (`rad`) internally (`deg` in UI/CSV), Meters per second (`m/s`), Nanoseconds (`int64` / `bigint`).
- **Quaternion Order:** `(x, y, z, w)` unit Hamilton quaternion.
- **Radial Doppler Sign Convention:**
  $$v_r = \hat{\mathbf{u}} \cdot (\mathbf{v}_{\text{target}} - \mathbf{v}_{\text{ego}})$$
  where $\hat{\mathbf{u}}$ is the unit ray direction from sensor to target. Static targets ahead of a forward-moving ego vehicle exhibit **negative** radial velocity (approaching).

---

## 40-Byte Binary Point Cloud Wire Protocol

The v1 point-cloud block used by the bridge is also the standalone **`.fmcwbin`** layout. It is not the same as a raw XYZI `.bin` from another dataset. Serialize every numeric field little-endian. The bridge HTTP v2 envelope is documented below.

### Frame Header (16 Bytes)

| Offset | Size | Type | Field | Description |
|---|---|---|---|---|
| `0` | 4 | `uint32` | `magic` | `0x464D4357` as a little-endian integer (file bytes `57 43 4D 46`) |
| `4` | 4 | `uint32` | `frameIndex` | Zero-based monotonic frame index |
| `8` | 4 | `uint32` | `pointCount` | Number of points $N$ (`<= 400,000`) |
| `12` | 4 | `uint32` | `version` | Protocol version (`1`) |

### Per-Point Record (40 Bytes × $N$)

| Offset | Size | Type | Field | Units / Notes |
|---|---|---|---|---|
| `0` | 4 | `float32` | `x` | Sensor frame X (`m`) |
| `4` | 4 | `float32` | `y` | Sensor frame Y (`m`) |
| `8` | 4 | `float32` | `z` | Sensor frame Z (`m`) |
| `12` | 4 | `float32` | `intensity` | Simulated normalized intensity; not calibrated optical power |
| `16` | 4 | `float32` | `doppler` | Radial Doppler velocity (`m/s`; zero is a placeholder for simulated ToF, not a measurement) |
| `20` | 4 | `float32` | `rangeStd` | Estimated range $\sigma_r$ (`m`) |
| `24` | 4 | `float32` | `dopplerStd` | Estimated Doppler $\sigma_v$ (`m/s`) |
| `28` | 4 | `uint32` | `ring` | Laser channel / ring index |
| `32` | 8 | `int64` | `timestampNs` | Exact nanosecond firing timestamp (`BigInt64Array` / `struct <q`) |

### Binary v2 HTTP envelope

For synchronized replay, send the `application/x-fmcw-frame-with-metadata` content type to `POST /session/{sid}/frame_bin`. The request concatenates a little-endian `uint32` UTF-8 metadata length, that many JSON bytes, and the complete v1 cloud block shown above. Byte length is not JavaScript string length.

| Metadata field | Meaning |
| --- | --- |
| `protocolVersion` | Must be `2` for the envelope. The inner cloud header still uses version `1`. |
| `timestamp`, `dt` | Frame time and interval in seconds. Keep the same epoch as the IMU. |
| `imuSamples` | Actual accelerometer and gyroscope sample objects, not a count. |
| `pointTimeOffsets`, `pointSensorIds` | Per-point offsets and sensor identities, in the same order as the v1 cloud. The list lengths must match the header. |

The legacy raw `application/octet-stream` cloud does not carry full frame timing or IMU. The JSON `/frame` route is simpler for a first adapter. The HTTP body limit also applies to envelope metadata, so the nominal point-count limit alone is not a valid byte budget. Read the actual client implementation in [bridgeClient.ts](../src/core/bridgeClient.ts).

## Local Bridge HTTP Endpoints

Base URL: `http://127.0.0.1:8765`. All endpoints except `GET /health` require `Authorization: Bearer <token>`.

| Method | Path | Auth | Content-Type | Description |
|---|---|---|---|---|
| `GET` | `/health` | No | `application/json` | Returns bridge status, OS, Python version, GPU info, ROS2 availability, and registered algorithm IDs |
| `GET` | `/logs` | Bearer | `application/json` | Returns the retained server log entries |
| `GET` | `/datasets/list` | Bearer | `application/json` | Lists files inside `--data-dir` |
| `POST` | `/algorithms/register` | Bearer | `application/json` | Validates and registers an external algorithm plugin (`id`, `name`, `runtime`, `command`) |
| `POST` | `/session/start` | Bearer | `application/json` | Starts a local worker for `pluginId` with `calibration` and returns `{ sessionId }`. Process execution is not an OS sandbox. |
| `POST` | `/session/{sid}/frame_bin` | Bearer | `application/octet-stream` | Accepts the v2 envelope or a legacy bare v1 cloud block; returns pose and timing |
| `POST` | `/session/{sid}/frame` | Bearer | `application/json` | Sends observation point objects and full IMU samples without binary packing. |
| `POST` | `/session/{sid}/stop` | Bearer | `application/json` | Sends `shutdown` to the worker, terminates the subprocess cleanly, and removes the session |

---

## Subprocess Stdin / Stdout JSON Contract

Each message is a single line of UTF-8 JSON terminated by `\n`:

- **Init:** `cmd: "init"`, `protocolVersion: 2`, nominal `calibration`, and a `parameters` object.
- **Init Response:** `{"ok": true}`
- **Frame:** `cmd: "frame"`, `protocolVersion: 2`, `frameIndex`, `timestamp`, `dt`, `calibration`, `points`, and `imuSamples`. Points are **named objects**, not tuples. The nanosecond time field is a string to retain integer precision in JSON. Use the [worker contract](algorithm-integration.md#3-ndjson-worker-contract) for the complete point and IMU fields.
- **Frame Response:**
  ```json
  {
    "ok": true,
    "pose": {
      "position": { "x": 1.25, "y": 0.02, "z": 0.0 },
      "quaternion": { "x": 0.0, "y": 0.0, "z": 0.01, "w": 0.99995 }
    },
    "velocityBody": { "x": 12.4, "y": 0.0, "z": 0.0 },
    "inlierRatio": 0.94
  }
  ```
- **Shutdown Request:** `{"cmd": "shutdown"}`

---

## Key TypeScript Interfaces (`src/core/types.ts`)

- `Pose6D` / `Twist6D` — Rigid-body pose and 6-DOF velocity in ROS REP-103.
- `ScenePresetId` — Scene IDs for authored sites, urban traffic and procedural presets.
- `ExperimentMode` — `'real_replay' | 'real_perturbation' | 'reconstruct_rescan' | 'mixed_reality' | 'synthetic_sim'`.
- `ScanMechanismId` & `FmcwLidarConfig` — Complete 11-pattern LiDAR specification, timing, modality (`'fmcw' | 'tof'`), and signal FFT settings.
- `LidarPoint` / `LidarFrame` — Single 4D echo and complete timestamped scan packet (strictly separated from ground-truth state).
- `ImuSample` — Timestamped 3-axis linear acceleration and angular velocity packet.
