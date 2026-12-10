# Algorithm Integration Guide

FMCW-Sim supports two seamless ways to develop and evaluate SLAM algorithms with strict **zero ground-truth leakage**:

1. **In-Browser TypeScript Solvers** (`src/core/slam/` & `src/core/algorithmRegistry.ts`)
2. **External Local Algorithms (Python / C++ / ROS2 / Docker)** via the hardened loopback bridge (`bridge/bridge_server.py`)

![FMCW-Sim Architecture](media/architecture.svg)

## 1. Starting the Hardened Local Bridge

The local bridge uses **Python 3.9+ stdlib only** (zero `pip install` dependencies required):

```bash
python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --data-dir ./datasets
```

On startup, the bridge prints an ephemeral authentication token (or reads `FMCW_BRIDGE_TOKEN` from your environment):

```text
[Bridge] Listening on http://127.0.0.1:8765
[Bridge] Auth Token (FMCW_BRIDGE_TOKEN): <random-hex-token>
```

Copy this token into **FMCW-Sim → Bridge → Bridge Bearer Token** and click **Connect**.

## 2. Security Model

Because the bridge executes local processes on your workstation, it enforces five strict defenses by default:

| Defense | Behavior |
|---|---|
| **Loopback-Only Binding** | Binds strictly to `127.0.0.1`. Refuses `0.0.0.0` or external interfaces unless `--allow-non-local` is explicitly passed. |
| **Bearer Authentication** | All mutating and sensitive endpoints require `Authorization: Bearer <token>` verified with constant-time `hmac.compare_digest`. |
| **Strict CORS `Origin` Allowlist** | Only local origins (`http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:5173`, `http://127.0.0.1:5173`) are allowed; never emits `Access-Control-Allow-Origin: *`. |
| **`shell=False` Subprocess Execution** | Rejects shell metacharacters (`;`, `|`, `&`, `` ` ``, `$(`) and only allows Python scripts or executable binaries located inside `--exec-dir`. |
| **Payload Cap & Timeouts** | Hard 16 MB request cap (`MAX_BODY_BYTES`), max 400,000 points/frame, 5-second per-frame subprocess timeout, and guaranteed cleanup on stop/exit. |

## 3. Writing an External Python SLAM Algorithm

Your external script communicates with `bridge_server.py` over **newline-delimited JSON on `stdin` / `stdout`**. See `bridge/sample_external_slam.py` for a verified working reference (IRLS Doppler ego-velocity odometry):

```python
import json
import sys

pose = {"position": {"x": 0.0, "y": 0.0, "z": 0.0}, "quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0}}

for line in sys.stdin:
    msg = json.loads(line)
    cmd = msg.get("cmd")
    if cmd == "init":
        # Calibration dict (extrinsics, scanPeriodSec, etc.)
        print(json.dumps({"ok": True}), flush=True)
    elif cmd == "frame":
        # msg["points"]: [[x, y, z, intensity, doppler, ring, timestampNs], ...]
        # Compute your pose estimate here (NEVER expect GT — none is sent)
        print(json.dumps({
            "ok": True,
            "pose": pose,
            "velocity": {"x": 0.0, "y": 0.0, "z": 0.0},
            "inlierRatio": 1.0
        }), flush=True)
    elif cmd == "shutdown":
        print(json.dumps({"ok": True}), flush=True)
        break
```

Register and launch your script from the **Bridge** tab (or via `POST /algorithms/register` with `command: "python3 bridge/sample_external_slam.py"`).

## 4. C++ & ROS2 Adapters (Provided Templates)

- **C++17 Adapter (`bridge/example_cpp_adapter.cpp`):** Demonstrates decoding the exact 40-byte little-endian binary frame format (`magic = 0x464D4357`) and streaming poses back over stdout. Compile locally with `g++ -O3 -std=c++17 bridge/example_cpp_adapter.cpp -o bridge/cpp_slam`.
- **ROS2 Bag Adapter (`bridge/ros2_bag_adapter.py`):** Template for reading ROS2 `.db3` / `.mcap` bags into the bridge workspace on Ubuntu/WSL2 with ROS2 Humble/Jazzy installed.
- **Docker (`bridge/Dockerfile`):** Containerized bridge environment for reproducible CI or workstation deployment:
  ```bash
  docker build -f bridge/Dockerfile -t fmcw-sim-bridge .
  docker run --rm -p 127.0.0.1:8765:8765 -e FMCW_BRIDGE_TOKEN=my-secret fmcw-sim-bridge
  ```

## 5. Locked-Observation Benchmarking

In the **Benchmarks** workspace (`src/core/experimentRunner.ts`), every selected algorithm (built-in or external) receives the **exact same locked sequence** of noisy 4D frames and IMU packets. Trajectories are evaluated post-hoc using SE(3) Umeyama alignment (`src/core/evaluation.ts`) to compute ATE RMSE, RPE translation/rotation, runtime per frame, and observability statistics.

## 6. Automated Bridge Verification

Run the included integration test suite (verifies loopback auth, Origin rejection, command injection blocking, binary frame decoding, and live subprocess execution of `sample_external_slam.py`):

```bash
python3 bridge/test_bridge.py
```
