#!/usr/bin/env python3
"""
FMCW-SLAM Studio — Local Scientific Algorithm Bridge Server (Ubuntu / WSL2 / Docker).

Zero-dependency Python 3.9+ HTTP + Binary ArrayBuffer bridge server so external C++, Python,
and ROS2 SLAM nodes (e.g. FMCW-LIO, FAST-LIO2, KISS-ICP) can run locally on the researcher's
workstation and exchange binary LiDAR frames (preserving exact int64 nanosecond timestamps!)
with the browser-based FMCW-SLAM Studio.

Usage:
  python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --data-dir ./datasets
"""

import argparse
import json
import os
import platform
import shutil
import struct
import subprocess
import sys
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List

HEADER_FMT = "<IIII"  # magic, frameIndex, pointCount, version (16 bytes)
POINT_FMT = "<fffffffIq"  # x, y, z, intensity, doppler, rangeStd, dopplerStd, ring, timestampNs (40 bytes)
MAGIC = 0x464D4357  # 'FMCW'

REGISTERED_ALGORITHMS: Dict[str, Dict[str, Any]] = {}
SESSIONS: Dict[str, Dict[str, Any]] = {}
SERVER_LOGS: List[str] = []
DATA_ROOT_DIR = os.path.abspath("./datasets")


def log_msg(msg: str) -> None:
    line = f"[{time.strftime('%H:%M:%S')}] {msg}"
    SERVER_LOGS.append(line)
    if len(SERVER_LOGS) > 200:
        del SERVER_LOGS[:-200]
    print(line, flush=True)


def detect_gpu() -> Dict[str, Any]:
    if not shutil.which("nvidia-smi"):
        return {"gpuName": None, "gpuVramMb": None}
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            text=True,
            timeout=2,
        ).strip()
        first = out.splitlines()[0].split(",")
        return {"gpuName": first[0].strip(), "gpuVramMb": float(first[1].strip())}
    except Exception:
        return {"gpuName": None, "gpuVramMb": None}


def decode_binary_lidar_frame(payload: bytes):
    if len(payload) < 16:
        raise ValueError("Payload shorter than 16-byte FMCW binary header")
    magic, frame_idx, count, version = struct.unpack_from(HEADER_FMT, payload, 0)
    if magic != MAGIC:
        raise ValueError(f"Invalid magic 0x{magic:08x}, expected 0x{MAGIC:08x}")
    expected = 16 + count * 40
    if len(payload) < expected:
        raise ValueError(f"Truncated binary frame: got {len(payload)} bytes, expected {expected}")
    pts = []
    offset = 16
    for _ in range(count):
        pts.append(struct.unpack_from(POINT_FMT, payload, offset))
        offset += 40
    return frame_idx, version, pts


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Frame-Index, X-Imu-Count")

    def _send_json(self, code: int, obj: Any) -> None:
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/health":
            gpu = detect_gpu()
            self._send_json(
                200,
                {
                    "status": "ok",
                    "platform": f"{platform.system()} {platform.release()} ({platform.machine()})",
                    "pythonVersion": sys.version.split()[0],
                    "ros2Available": shutil.which("ros2") is not None,
                    "gpuName": gpu["gpuName"],
                    "gpuVramMb": gpu["gpuVramMb"],
                    "registeredAlgorithms": list(REGISTERED_ALGORITHMS.keys()),
                    "dataRootDir": DATA_ROOT_DIR,
                },
            )
            return

        if self.path == "/logs":
            self._send_json(200, {"logs": SERVER_LOGS[-100:]})
            return

        if self.path == "/datasets/list":
            files = []
            if os.path.isdir(DATA_ROOT_DIR):
                for name in sorted(os.listdir(DATA_ROOT_DIR)):
                    full = os.path.join(DATA_ROOT_DIR, name)
                    if os.path.isfile(full):
                        files.append({"name": name, "sizeBytes": os.path.getsize(full)})
            self._send_json(200, {"dataRootDir": DATA_ROOT_DIR, "files": files})
            return

        self._send_json(404, {"error": f"Unknown endpoint {self.path}"})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else b""

        if self.path == "/algorithms/register":
            plugin = json.loads(body.decode("utf-8"))
            pid = plugin.get("id", f"algo_{uuid.uuid4().hex[:6]}")
            REGISTERED_ALGORITHMS[pid] = plugin
            log_msg(f"Registered external algorithm: {pid} ({plugin.get('runtime')})")
            self._send_json(200, {"ok": True, "message": f"Registered {pid}"})
            return

        if self.path == "/session/start":
            req = json.loads(body.decode("utf-8"))
            sid = uuid.uuid4().hex[:10]
            SESSIONS[sid] = {
                "pluginId": req.get("pluginId"),
                "calibration": req.get("calibration"),
                "pose": {"position": {"x": 0.0, "y": 0.0, "z": 0.0}, "quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0}},
                "frameCount": 0,
            }
            log_msg(f"Started bridge session {sid} for {req.get('pluginId')}")
            self._send_json(200, {"ok": True, "sessionId": sid})
            return

        if self.path.startswith("/session/") and self.path.endswith("/frame_bin"):
            sid = self.path.split("/")[2]
            sess = SESSIONS.get(sid)
            if not sess:
                self._send_json(404, {"error": f"Unknown session {sid}"})
                return
            t0 = time.perf_counter()
            try:
                frame_idx, _ver, pts = decode_binary_lidar_frame(body)
                # Forward decoded binary frame to example Python Doppler ego-velocity solver
                # (Researchers plug their C++ / ROS2 / PyTorch solver right here!)
                from example_python_algo import estimate_doppler_velocity_irls

                vx, vy, vz = estimate_doppler_velocity_irls(pts)
                dt = float(sess.get("calibration", {}).get("scanPeriodSec", 0.1))
                pos = sess["pose"]["position"]
                pos["x"] += vx * dt
                pos["y"] += vy * dt
                pos["z"] += vz * dt
                sess["frameCount"] += 1
                runtime_ms = (time.perf_counter() - t0) * 1000.0
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "frameIndex": frame_idx,
                        "pointCount": len(pts),
                        "pose": sess["pose"],
                        "velocityBody": {"x": vx, "y": vy, "z": vz},
                        "runtimeMs": runtime_ms,
                    },
                )
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        self._send_json(404, {"error": f"Unknown POST endpoint {self.path}"})


def main() -> None:
    global DATA_ROOT_DIR
    parser = argparse.ArgumentParser(description="FMCW-SLAM Studio Local Research Bridge")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--data-dir", default="./datasets")
    args = parser.parse_args()
    DATA_ROOT_DIR = os.path.abspath(args.data_dir)
    os.makedirs(DATA_ROOT_DIR, exist_ok=True)
    log_msg(f"FMCW-SLAM Studio Local Bridge listening on http://{args.host}:{args.port}")
    log_msg(f"Local dataset root: {DATA_ROOT_DIR}")
    server = ThreadingHTTPServer((args.host, args.port), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log_msg("Bridge server stopped.")


if __name__ == "__main__":
    main()
