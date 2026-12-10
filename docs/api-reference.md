# API & Wire Protocol Reference

This document specifies the coordinate conventions, binary wire protocol, HTTP bridge endpoints, and core TypeScript interfaces used across **FMCW-Sim**.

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

Used by `/session/{sid}/frame_bin` and `.bin` exports (`src/core/bridgeClient.ts`, `bridge/bridge_server.py`). All fields are **Little-Endian**.

### Frame Header (16 Bytes)

| Offset | Size | Type | Field | Description |
|---|---|---|---|---|
| `0` | 4 | `uint32` | `magic` | `0x464D4357` (ASCII `'FMCW'`) |
| `4` | 4 | `uint32` | `frameIndex` | Zero-based monotonic frame index |
| `8` | 4 | `uint32` | `pointCount` | Number of points $N$ (`<= 400,000`) |
| `12` | 4 | `uint32` | `version` | Protocol version (`1`) |

### Per-Point Record (40 Bytes × $N$)

| Offset | Size | Type | Field | Units / Notes |
|---|---|---|---|---|
| `0` | 4 | `float32` | `x` | Sensor frame X (`m`) |
| `4` | 4 | `float32` | `y` | Sensor frame Y (`m`) |
| `8` | 4 | `float32` | `z` | Sensor frame Z (`m`) |
| `12` | 4 | `float32` | `intensity` | Calibrated return intensity `[0, 1]` |
| `16` | 4 | `float32` | `doppler` | Radial Doppler velocity (`m/s`; `0.0` on ToF sensors) |
| `20` | 4 | `float32` | `rangeStd` | Estimated range $\sigma_r$ (`m`) |
| `24` | 4 | `float32` | `dopplerStd` | Estimated Doppler $\sigma_v$ (`m/s`) |
| `28` | 4 | `uint32` | `ring` | Laser channel / ring index |
| `32` | 8 | `int64` | `timestampNs` | Exact nanosecond firing timestamp (`BigInt64Array` / `struct <q`) |

---

## Local Bridge HTTP Endpoints

Base URL: `http://127.0.0.1:8765`. All endpoints except `GET /health` require `Authorization: Bearer <token>`.

| Method | Path | Auth | Content-Type | Description |
|---|---|---|---|---|
| `GET` | `/health` | No | `application/json` | Returns bridge status, OS, Python version, GPU info, ROS2 availability, and registered algorithm IDs |
| `GET` | `/logs` | Bearer | `application/json` | Returns last 100 server log lines |
| `GET` | `/datasets/list` | Bearer | `application/json` | Lists files inside `--data-dir` |
| `POST` | `/algorithms/register` | Bearer | `application/json` | Validates and registers an external algorithm plugin (`id`, `name`, `runtime`, `command`) |
| `POST` | `/session/start` | Bearer | `application/json` | Spawns an isolated `shell=False` subprocess for `pluginId` with `calibration` and returns `{ sessionId }` |
| `POST` | `/session/{sid}/frame_bin` | Bearer | `application/octet-stream` | Decodes a 40B binary frame, forwards points to the subprocess worker, and returns the estimated pose & timing |
| `POST` | `/session/{sid}/stop` | Bearer | `application/json` | Sends `shutdown` to the worker, terminates the subprocess cleanly, and removes the session |

---

## Subprocess Stdin / Stdout JSON Contract

Each message is a single line of UTF-8 JSON terminated by `\n`:

- **Init Request:** `{"cmd": "init", "calibration": { ... }}`
- **Init Response:** `{"ok": true}`
- **Frame Request:** `{"cmd": "frame", "frameIndex": 0, "dt": 0.1, "points": [[x, y, z, intensity, doppler, ring, timestampNs], ...]}`
- **Frame Response:**
  ```json
  {
    "ok": true,
    "pose": {
      "position": { "x": 1.25, "y": 0.02, "z": 0.0 },
      "quaternion": { "x": 0.0, "y": 0.0, "z": 0.01, "w": 0.99995 }
    },
    "velocity": { "x": 12.4, "y": 0.0, "z": 0.0 },
    "inlierRatio": 0.94
  }
  ```
- **Shutdown Request:** `{"cmd": "shutdown"}`

---

## Key TypeScript Interfaces (`src/core/types.ts`)

- `Pose6D` / `Twist6D` — Rigid-body pose and 6-DOF velocity in ROS REP-103.
- `ScenePresetId` — Union of all 9 built-in kilometer-scale world IDs.
- `ExperimentMode` — `'real_replay' | 'real_perturbation' | 'reconstruct_rescan' | 'mixed_reality' | 'synthetic_sim'`.
- `ScanMechanismId` & `FmcwLidarConfig` — Complete 11-pattern LiDAR specification, timing, modality (`'fmcw' | 'tof'`), and signal FFT settings.
- `LidarPoint` / `LidarFrame` — Single 4D echo and complete timestamped scan packet (strictly separated from ground-truth state).
- `ImuSample` — Timestamped 3-axis linear acceleration and angular velocity packet.
