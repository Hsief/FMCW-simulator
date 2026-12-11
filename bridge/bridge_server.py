#!/usr/bin/env python3
"""
FMCW-Sim — Hardened Local External Algorithm Bridge Server (Ubuntu / WSL2 / macOS / Docker).

Zero-dependency Python 3.9+ HTTP + Binary ArrayBuffer bridge server that spawns and
communicates with real external Python / C++ / ROS2 SLAM algorithms over isolated
newline-delimited JSON stdin/stdout subprocess pipes.

Security Hardening:
  1. Binds strictly to 127.0.0.1 loopback by default (refuses 0.0.0.0 unless --allow-non-local).
  2. Requires Bearer token authentication (Authorization: Bearer <token>) on all mutating and
     sensitive endpoints. Uses FMCW_BRIDGE_TOKEN env var or generates a fresh ephemeral token on boot.
  3. Enforces strict Origin allowlist (no Access-Control-Allow-Origin: * wildcard).
  4. Enforces strict payload size limit (16 MB max) and schema validation.
  5. Spawns external algorithms with shell=False using an explicit executable allowlist
     (python3/python or verified binaries inside --exec-dir), enforcing frame timeouts and
     guaranteed process termination on session stop or server shutdown.

Usage:
  python3 bridge/bridge_server.py --port 8765
"""

import argparse
import atexit
import hmac
import json
import os
import platform
import queue
import secrets
import shlex
import shutil
import struct
import subprocess
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Set, Tuple
from protocol import clean_calibration, clean_frame, clean_worker_response

HEADER_FMT = "<IIII"  # magic, frameIndex, pointCount, version (16 bytes)
POINT_FMT = "<fffffffIq"  # x, y, z, intensity, doppler, rangeStd, dopplerStd, ring, timestampNs (40 bytes)
MAGIC = 0x464D4357  # 'FMCW'
MAX_BODY_BYTES = 16 * 1024 * 1024  # 16 MB hard cap

REGISTERED_ALGORITHMS: Dict[str, Dict[str, Any]] = {}
SESSIONS: Dict[str, Dict[str, Any]] = {}
SESSIONS_LOCK = threading.Lock()
SERVER_LOGS: List[str] = []

DATA_ROOT_DIR = os.path.abspath("./datasets")
EXEC_ROOT_DIR = os.path.abspath(".")
AUTH_TOKEN = ""
ALLOWED_ORIGINS: Set[str] = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}
ALLOWED_BIN_NAMES: Set[str] = {"python", "python3", os.path.basename(sys.executable)}
FRAME_TIMEOUT_SEC = 5.0
MAX_SESSIONS = 8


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


def decode_binary_lidar_frame(payload: bytes) -> Tuple[int, int, List[Tuple[Any, ...]]]:
    if len(payload) < 16:
        raise ValueError("Payload shorter than 16-byte FMCW binary header")
    magic, frame_idx, count, version = struct.unpack_from(HEADER_FMT, payload, 0)
    if magic != MAGIC:
        raise ValueError(f"Invalid magic 0x{magic:08x}, expected 0x{MAGIC:08x}")
    if version != 1:
        raise ValueError(f"Unsupported binary frame version {version}")
    if count > 400_000:
        raise ValueError(f"Point count {count} exceeds maximum 400,000 points per frame")
    expected = 16 + count * 40
    if len(payload) != expected:
        raise ValueError(f"Binary length mismatch: got {len(payload)} bytes, expected exactly {expected}")
    pts: List[Tuple[Any, ...]] = []
    offset = 16
    for _ in range(count):
        pts.append(struct.unpack_from(POINT_FMT, payload, offset))
        offset += 40
    return frame_idx, version, pts


def decode_frame_request(body: bytes, content_type: str, calibration: Dict[str, Any], legacy_imu_count: int = 0) -> Dict[str, Any]:
    if content_type.split(';')[0] == 'application/json':
        return clean_frame(json.loads(body.decode('utf-8')), calibration)
    metadata: Dict[str, Any] = {}
    if content_type.split(';')[0] == 'application/x-fmcw-frame-with-metadata':
        if len(body) < 4:
            raise ValueError('Binary envelope is shorter than its metadata length prefix')
        metadata_size = struct.unpack_from('<I', body, 0)[0]
        if metadata_size > len(body) - 20:
            raise ValueError('Truncated binary metadata envelope')
        metadata = json.loads(body[4:4 + metadata_size].decode('utf-8'))
        if not isinstance(metadata, dict) or metadata.get('protocolVersion') != 2:
            raise ValueError('Expected protocolVersion 2 envelope metadata')
        body = body[4 + metadata_size:]
    elif content_type.split(';')[0] != 'application/octet-stream':
        raise ValueError('Unsupported frame Content-Type')
    elif legacy_imu_count:
        raise ValueError('X-Imu-Count is not IMU data; use the v2 binary envelope or JSON /frame endpoint')
    frame_index, _, pts = decode_binary_lidar_frame(body)
    timestamp = metadata.get('timestamp', min((p[8] for p in pts), default=0) / 1e9)
    dt = metadata.get('dt', calibration.get('scanPeriodSec', 0.1))
    offsets = metadata.get('pointTimeOffsets')
    sensor_ids = metadata.get('pointSensorIds')
    for values in (offsets, sensor_ids):
        if values is not None and (not isinstance(values, list) or len(values) != len(pts)):
            raise ValueError('Per-point metadata length must match binary pointCount')
    points = [{
        'x': p[0], 'y': p[1], 'z': p[2], 'intensity': p[3], 'doppler': p[4],
        'rangeStd': p[5], 'dopplerStd': p[6], 'ring': p[7], 'timestampNs': str(p[8]),
        'timestamp': p[8] / 1e9,
        'timeOffset': offsets[i] if offsets is not None else p[8] / 1e9 - timestamp,
        'sensorId': sensor_ids[i] if sensor_ids is not None else 'fmcw_main',
    } for i, p in enumerate(pts)]
    return clean_frame({'frameIndex': frame_index, 'timestamp': timestamp, 'dt': dt,
                        'points': points, 'imuSamples': metadata.get('imuSamples', [])}, calibration)


def validate_working_dir(value: str) -> str:
    root = os.path.realpath(EXEC_ROOT_DIR)
    path = os.path.realpath(os.path.join(root, value or '.'))
    if os.path.commonpath([root, path]) != root or not os.path.isdir(path):
        raise ValueError('workingDir must be an existing directory inside --exec-dir')
    return path


def validate_command_argv(command_str: str) -> List[str]:
    """
    Parse and validate an external algorithm command strictly with shell=False.
    Allows:
      - python / python3 / sys.executable running a script inside EXEC_ROOT_DIR
      - local executable binaries located inside EXEC_ROOT_DIR
    Rejects shell metacharacters and arbitrary executables outside EXEC_ROOT_DIR.
    """
    if not command_str or not isinstance(command_str, str):
        raise ValueError("Empty external algorithm command")
    if any(ch in command_str for ch in (";", "|", "&", "`", "$(", "\n", "\r")):
        raise ValueError("Disallowed shell metacharacters in command")

    argv = shlex.split(command_str)
    if not argv:
        raise ValueError("Empty parsed argv")

    exe = argv[0]
    exe_base = os.path.basename(exe)
    exec_root_real = os.path.realpath(EXEC_ROOT_DIR)

    if exe_base in ALLOWED_BIN_NAMES:
        # Resolve to current interpreter for reliability
        resolved_exe = sys.executable
        if len(argv) < 2:
            raise ValueError("Python command must specify a script path inside the workspace")
        script_abs = os.path.realpath(os.path.join(exec_root_real, argv[1]) if not os.path.isabs(argv[1]) else argv[1])
        if not (script_abs == exec_root_real or script_abs.startswith(exec_root_real + os.sep)):
            raise ValueError(f"Script path {argv[1]} must reside within {exec_root_real}")
        if not os.path.isfile(script_abs):
            raise ValueError(f"Algorithm script not found: {script_abs}")
        return [resolved_exe, script_abs, *argv[2:]]

    # Direct local binary inside EXEC_ROOT_DIR
    bin_abs = os.path.realpath(os.path.join(exec_root_real, exe) if not os.path.isabs(exe) else exe)
    if not (bin_abs == exec_root_real or bin_abs.startswith(exec_root_real + os.sep)):
        raise ValueError(f"Executable {exe} is outside allowed directory {exec_root_real}")
    if not os.path.isfile(bin_abs) or not os.access(bin_abs, os.X_OK):
        raise ValueError(f"Executable not found or not executable: {bin_abs}")
    return [bin_abs, *argv[1:]]


class SubprocessAlgorithmWorker:
    """Manages an isolated external SLAM subprocess communicating via newline-delimited JSON."""

    def __init__(self, argv: List[str], calibration: Dict[str, Any], working_dir: Optional[str] = None,
                 parameters: Optional[Dict[str, Any]] = None) -> None:
        self.argv = argv
        self.proc = subprocess.Popen(
            argv,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
            shell=False,
            cwd=working_dir,
            env={k: v for k, v in os.environ.items() if k != "FMCW_BRIDGE_TOKEN"},
        )
        self._out_q: "queue.Queue[Optional[str]]" = queue.Queue()
        self._stderr_tail: List[str] = []
        self._lock = threading.Lock()
        self._closed = False

        self._stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self._stderr_thread = threading.Thread(target=self._read_stderr, daemon=True)
        self._stdout_thread.start()
        self._stderr_thread.start()

        # Send init message
        try:
            init_resp = self.send_and_recv({"cmd": "init", "protocolVersion": 2, "calibration": calibration,
                                           "parameters": parameters or {}}, timeout=FRAME_TIMEOUT_SEC)
        except Exception:
            self.close()
            raise
        if init_resp.get("ok") is not True:
            self.close()
            raise RuntimeError(f"External algorithm failed init: {init_resp}")

    def _read_stdout(self) -> None:
        assert self.proc.stdout is not None
        try:
            for line in self.proc.stdout:
                self._out_q.put(line)
        finally:
            self._out_q.put(None)

    def _read_stderr(self) -> None:
        assert self.proc.stderr is not None
        for line in self.proc.stderr:
            msg = line.strip()
            if msg:
                self._stderr_tail.append(msg)
                if len(self._stderr_tail) > 20:
                    del self._stderr_tail[:-20]

    def send_and_recv(self, payload: Dict[str, Any], timeout: float = FRAME_TIMEOUT_SEC) -> Dict[str, Any]:
        with self._lock:
            if self._closed or self.proc.poll() is not None:
                raise RuntimeError(f"External worker exited early (code={self.proc.poll()}, stderr={self._stderr_tail[-3:]})")
            assert self.proc.stdin is not None
            # A worker that never reads stdin must not evade the timeout by filling the pipe.
            write_done: "queue.Queue[Optional[Exception]]" = queue.Queue(maxsize=1)
            def write_request() -> None:
                try:
                    self.proc.stdin.write(json.dumps(payload, separators=(",", ":"), allow_nan=False) + "\n")
                    self.proc.stdin.flush()
                    write_done.put(None)
                except Exception as exc:
                    write_done.put(exc)
            deadline = time.monotonic() + timeout
            writer = threading.Thread(target=write_request, daemon=True)
            writer.start()
            try:
                write_error = write_done.get(timeout=timeout)
                if write_error is not None:
                    raise RuntimeError(f'Cannot write to external worker: {write_error}')
                line = self._out_q.get(timeout=max(0.001, deadline - time.monotonic()))
            except queue.Empty:
                # Terminate before closing a pipe whose writer may still be blocked.
                self.proc.kill()
                writer.join(timeout=1)
                self.close()
                raise TimeoutError(f"External algorithm timed out after {timeout:.1f}s")
            if line is None:
                self.close()
                raise RuntimeError(f"External worker closed stdout unexpectedly (stderr={self._stderr_tail[-3:]})")
            try:
                response = json.loads(line)
                if not isinstance(response, dict):
                    raise ValueError('Expected one JSON object per stdout line')
                return response
            except (ValueError, TypeError) as exc:
                self.close()
                raise RuntimeError(f'Invalid worker stdout; write diagnostics to stderr: {exc}') from exc

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        if self._lock.locked() and self.proc.poll() is None:
            # A stop/cancel may arrive while stdin is blocked or the worker is computing.
            self.proc.kill()
        try:
            if self.proc.stdin and not self.proc.stdin.closed:
                try:
                    self.proc.stdin.write(json.dumps({"cmd": "shutdown"}) + "\n")
                    self.proc.stdin.flush()
                except Exception:
                    pass
                self.proc.stdin.close()
        except Exception:
            pass
        try:
            self.proc.wait(timeout=1.5)
        except Exception:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=1.5)
            except Exception:
                self.proc.kill()
                self.proc.wait(timeout=1.5)
        self._stdout_thread.join(timeout=1)
        self._stderr_thread.join(timeout=1)
        for stream in (self.proc.stdout, self.proc.stderr):
            if stream and not stream.closed:
                stream.close()


def cleanup_all_sessions() -> None:
    with SESSIONS_LOCK:
        for sid, sess in list(SESSIONS.items()):
            worker: Optional[SubprocessAlgorithmWorker] = sess.get("worker")
            if worker is not None:
                worker.close()
            SESSIONS.pop(sid, None)


atexit.register(cleanup_all_sessions)


class BridgeHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        # Suppress default noisy stderr request log; rely on structured log_msg
        return

    def _origin_allowed(self) -> Tuple[bool, Optional[str]]:
        origin = self.headers.get("Origin")
        if origin is None:
            # Non-browser clients (curl, Python tests, ROS2 nodes) have no Origin header
            return True, None
        if origin in ALLOWED_ORIGINS:
            return True, origin
        return False, origin

    def _send_cors(self, allowed_origin: Optional[str]) -> None:
        if allowed_origin:
            self.send_header("Access-Control-Allow-Origin", allowed_origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Frame-Index, X-Imu-Count")
        # Chrome may preflight a public-site request to loopback. Still gated by the exact Origin allowlist.
        if allowed_origin and self.headers.get('Access-Control-Request-Private-Network') == 'true':
            self.send_header('Access-Control-Allow-Private-Network', 'true')

    def _send_json(self, code: int, obj: Any, allowed_origin: Optional[str] = None) -> None:
        body = json.dumps(obj, allow_nan=False).encode("utf-8")
        self.send_response(code)
        self._send_cors(allowed_origin)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_origin_or_reject(self) -> Tuple[bool, Optional[str]]:
        ok, origin = self._origin_allowed()
        if not ok:
            self._send_json(403, {"error": f"Origin '{origin}' is not in the local bridge allowlist"}, None)
            return False, None
        return True, origin

    def _check_bearer_auth(self, allowed_origin: Optional[str]) -> bool:
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            self._send_json(401, {"error": "Missing Authorization: Bearer <token> header"}, allowed_origin)
            return False
        provided = auth[len("Bearer "):].strip()
        if not hmac.compare_digest(provided, AUTH_TOKEN):
            self._send_json(401, {"error": "Invalid Bearer token"}, allowed_origin)
            return False
        return True

    def do_OPTIONS(self) -> None:
        ok, origin = self._check_origin_or_reject()
        if not ok:
            return
        self.send_response(204)
        self._send_cors(origin)
        self.end_headers()

    def do_GET(self) -> None:
        ok, origin = self._check_origin_or_reject()
        if not ok:
            return

        if self.path == "/health":
            # Permit an unauthenticated availability check, but reject an incorrect supplied token.
            if "Authorization" in self.headers and not self._check_bearer_auth(origin):
                return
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
                    "authRequired": True,
                },
                origin,
            )
            return

        if not self._check_bearer_auth(origin):
            return

        if self.path == "/logs":
            self._send_json(200, {"logs": SERVER_LOGS[-100:]}, origin)
            return

        if self.path == "/datasets/list":
            files = []
            if os.path.isdir(DATA_ROOT_DIR):
                for name in sorted(os.listdir(DATA_ROOT_DIR)):
                    full = os.path.join(DATA_ROOT_DIR, name)
                    if os.path.isfile(full):
                        files.append({"name": name, "sizeBytes": os.path.getsize(full)})
            self._send_json(200, {"dataRootDir": DATA_ROOT_DIR, "files": files}, origin)
            return

        self._send_json(404, {"error": f"Unknown endpoint {self.path}"}, origin)

    def do_POST(self) -> None:
        ok, origin = self._check_origin_or_reject()
        if not ok:
            return
        if not self._check_bearer_auth(origin):
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"}, origin)
            return

        if length < 0 or length > MAX_BODY_BYTES:
            self._send_json(413, {"error": f"Payload size {length} exceeds {MAX_BODY_BYTES} byte limit"}, origin)
            return

        body = self.rfile.read(length) if length > 0 else b""

        if self.path == "/algorithms/register":
            try:
                plugin = json.loads(body.decode("utf-8"))
                if not isinstance(plugin, dict):
                    raise ValueError("Plugin registration payload must be a JSON object")
                pid = str(plugin.get("id") or f"algo_{uuid.uuid4().hex[:6]}")
                cmd = plugin.get("command") or plugin.get("launchCommand") or ""
                if cmd:
                    # Validate command eagerly so unsafe commands fail at registration time
                    validate_command_argv(cmd)
                else:
                    raise ValueError('A concrete NDJSON adapter command is required')
                validate_working_dir(plugin.get('workingDir') or '.')
                REGISTERED_ALGORITHMS[pid] = plugin
                log_msg(f"Registered external algorithm: {pid} (runtime={plugin.get('runtime', 'external')})")
                self._send_json(200, {"ok": True, "message": f"Registered {pid}", "id": pid}, origin)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)}, origin)
            return

        if self.path == "/session/start":
            try:
                req = json.loads(body.decode("utf-8"))
                if not isinstance(req, dict):
                    raise ValueError("Session start body must be a JSON object")
                pid = str(req.get("pluginId") or "")
                cal = clean_calibration(req.get('calibration', {}))
                plugin = REGISTERED_ALGORITHMS.get(pid)
                if not plugin:
                    self._send_json(404, {"error": f"Algorithm '{pid}' is not registered"}, origin)
                    return

                with SESSIONS_LOCK:
                    if len(SESSIONS) >= MAX_SESSIONS:
                        self._send_json(429, {'error': 'Maximum concurrent sessions reached'}, origin)
                        return
                cmd = plugin.get("command") or plugin.get("launchCommand")
                argv = validate_command_argv(cmd)
                parameters = json.loads(plugin.get('customParamsJson') or '{}')
                if not isinstance(parameters, dict):
                    raise ValueError('customParamsJson must contain an object')
                worker = SubprocessAlgorithmWorker(argv, cal, validate_working_dir(plugin.get('workingDir') or '.'), parameters)

                sid = uuid.uuid4().hex[:12]
                with SESSIONS_LOCK:
                    SESSIONS[sid] = {
                        "pluginId": pid,
                        "calibration": cal,
                        "worker": worker,
                        "frameCount": 0,
                        'frameLock': threading.Lock(),
                        'lastTimestamp': None,
                    }
                log_msg(f"Started isolated subprocess session {sid} for '{pid}'")
                self._send_json(200, {"ok": True, "sessionId": sid, "mode": "subprocess"}, origin)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)}, origin)
            return

        if self.path.startswith("/session/") and self.path.endswith("/stop"):
            sid = self.path.split("/")[2]
            with SESSIONS_LOCK:
                sess = SESSIONS.pop(sid, None)
            if not sess:
                self._send_json(404, {"error": f"Unknown session {sid}"}, origin)
                return
            worker = sess.get("worker")
            if worker is not None:
                worker.close()
            log_msg(f"Stopped bridge session {sid}")
            self._send_json(200, {"ok": True, "sessionId": sid}, origin)
            return

        if self.path.startswith("/session/") and (self.path.endswith("/frame_bin") or self.path.endswith('/frame')):
            sid = self.path.split("/")[2]
            with SESSIONS_LOCK:
                sess = SESSIONS.get(sid)
            if not sess:
                self._send_json(404, {"error": f"Unknown session {sid}"}, origin)
                return
            t0 = time.perf_counter()
            if not sess['frameLock'].acquire(blocking=False):
                self._send_json(409, {'error': 'A frame is already being processed in this session'}, origin)
                return
            sent_to_worker = False
            try:
                frame = decode_frame_request(body, self.headers.get('Content-Type', ''), sess['calibration'],
                                             int(self.headers.get('X-Imu-Count', '0')))
                previous = sess['lastTimestamp']
                if previous is None and self.headers.get('Content-Type', '').split(';')[0] != 'application/octet-stream' and frame['dt'] != 0:
                    raise ValueError('The first frame must have dt=0')
                if previous is not None:
                    interval = frame['timestamp'] - previous
                    if interval <= 0:
                        raise ValueError('Frame timestamps must strictly increase')
                    if abs(interval - frame['dt']) > 1e-6 * max(1, interval):
                        raise ValueError('dt does not agree with the actual frame timestamps')
                worker: SubprocessAlgorithmWorker = sess["worker"]
                sent_to_worker = True
                resp = clean_worker_response(worker.send_and_recv(frame, timeout=FRAME_TIMEOUT_SEC))
                sess["frameCount"] += 1
                sess['lastTimestamp'] = frame['timestamp']
                runtime_ms = (time.perf_counter() - t0) * 1000.0
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "frameIndex": frame['frameIndex'],
                        'timestamp': frame['timestamp'],
                        "pointCount": len(frame['points']),
                        'imuCount': len(frame['imuSamples']),
                        **resp,
                        "runtimeMs": runtime_ms,
                    },
                    origin,
                )
            except TimeoutError as exc:
                with SESSIONS_LOCK:
                    SESSIONS.pop(sid, None)
                self._send_json(504, {"error": str(exc)}, origin)
            except Exception as exc:
                if sent_to_worker:
                    with SESSIONS_LOCK:
                        SESSIONS.pop(sid, None)
                    sess['worker'].close()
                self._send_json(400, {"error": str(exc)}, origin)
            finally:
                sess['frameLock'].release()
            return

        self._send_json(404, {"error": f"Unknown POST endpoint {self.path}"}, origin)


def create_server(
    host: str = "127.0.0.1",
    port: int = 8765,
    data_dir: str = "./datasets",
    exec_dir: str = ".",
    token: Optional[str] = None,
    allowed_origins: Optional[List[str]] = None,
    allow_non_local: bool = False,
) -> Tuple[ThreadingHTTPServer, str]:
    global DATA_ROOT_DIR, EXEC_ROOT_DIR, AUTH_TOKEN, ALLOWED_ORIGINS

    if host not in ("127.0.0.1", "localhost", "::1") and not allow_non_local:
        raise ValueError(
            f"Refusing to bind to non-loopback host '{host}' without --allow-non-local flag."
        )

    DATA_ROOT_DIR = os.path.abspath(data_dir)
    EXEC_ROOT_DIR = os.path.abspath(exec_dir)
    os.makedirs(DATA_ROOT_DIR, exist_ok=True)

    AUTH_TOKEN = token or os.environ.get("FMCW_BRIDGE_TOKEN") or secrets.token_urlsafe(24)
    if allowed_origins:
        for o in allowed_origins:
            if o.strip() and o.strip() != "*":
                ALLOWED_ORIGINS.add(o.strip())

    server = ThreadingHTTPServer((host, port), BridgeHandler)
    return server, AUTH_TOKEN


def main() -> None:
    parser = argparse.ArgumentParser(description="FMCW-Sim Hardened Local External Algorithm Bridge")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default 127.0.0.1 loopback only)")
    parser.add_argument("--port", type=int, default=8765, help="Bind port (default 8765)")
    parser.add_argument("--data-dir", default="./datasets", help="Local dataset directory")
    parser.add_argument("--exec-dir", default=".", help="Allowed root directory for external algorithm scripts/binaries")
    parser.add_argument("--allowed-origin", action="append", default=[], help="Additional trusted browser Origin")
    parser.add_argument("--allow-non-local", action="store_true", help="Explicitly allow non-loopback binding")
    args = parser.parse_args()

    server, token = create_server(
        host=args.host,
        port=args.port,
        data_dir=args.data_dir,
        exec_dir=args.exec_dir,
        allowed_origins=args.allowed_origin,
        allow_non_local=args.allow_non_local,
    )
    log_msg(f"FMCW-Sim Local Bridge listening on http://{args.host}:{server.server_port}")
    log_msg(f"Allowed exec root: {EXEC_ROOT_DIR}")
    log_msg(f"Allowed origins: {sorted(ALLOWED_ORIGINS)}")
    print(f"FMCW_BRIDGE_TOKEN={token}", flush=True)
    log_msg("Copy the Bearer token above into FMCW-Sim -> Bridge tab (kept in browser memory only).")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log_msg("Bridge server shutting down...")
    finally:
        cleanup_all_sessions()
        server.server_close()


if __name__ == "__main__":
    main()
