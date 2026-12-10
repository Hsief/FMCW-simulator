#!/usr/bin/env python3
"""
Automated Security & Subprocess Execution Test Suite for bridge/bridge_server.py.

Verifies:
  1. Non-loopback binding refused without --allow-non-local.
  2. Missing or wrong Bearer token returns 401 Unauthorized.
  3. Untrusted Origin returns 403 Forbidden (no wildcard CORS).
  4. Shell metacharacter injection in command is rejected with 400.
  5. Authorized registration + session start spawns real bridge/sample_external_slam.py subprocess,
     processes a 40B binary FMCW frame (magic 0x464D4357), accurately recovers ego velocity
     via IRLS Doppler, and cleans up the subprocess on session stop.
"""

import json
import math
import os
import struct
import sys
import threading
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_server  # noqa: E402


def pack_synthetic_fmcw_frame(frame_idx: int, vx_true: float, vy_true: float, vz_true: float) -> bytes:
    """Create a synthetic static environment frame seen by an ego moving at (vx_true, vy_true, vz_true)."""
    pts = []
    for k in range(48):
        az = (k / 48.0) * 2.0 * math.pi
        el = -0.15 + 0.30 * ((k % 4) / 3.0)
        r = 18.0 + (k % 7) * 2.5
        ux = math.cos(el) * math.cos(az)
        uy = math.cos(el) * math.sin(az)
        uz = math.sin(el)
        x, y, z = r * ux, r * uy, r * uz
        # Static target: radial velocity = -dot(u, v_ego)
        doppler = -(ux * vx_true + uy * vy_true + uz * vz_true)
        # Add 3 dynamic outliers to test IRLS robustness
        if k in (5, 19, 33):
            doppler += 9.5
        pts.append((x, y, z, 0.75, doppler, 0.02, 0.03, k % 16, frame_idx * 100_000_000 + k * 1000))

    buf = bytearray(struct.pack(bridge_server.HEADER_FMT, bridge_server.MAGIC, frame_idx, len(pts), 1))
    for p in pts:
        buf.extend(struct.pack(bridge_server.POINT_FMT, *p))
    return bytes(buf)


class TestHardenedBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        cls.server, cls.token = bridge_server.create_server(
            host="127.0.0.1",
            port=0,  # ephemeral port
            data_dir=os.path.join(repo_root, "datasets"),
            exec_dir=repo_root,
            token="test_ephemeral_token_9911",
        )
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        bridge_server.cleanup_all_sessions()
        cls.server.shutdown()
        cls.server.server_close()

    def _req(self, path: str, method: str = "GET", data: bytes = None, headers: dict = None):
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                return resp.status, dict(resp.headers), resp.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def test_refuses_non_loopback_without_flag(self) -> None:
        with self.assertRaises(ValueError):
            bridge_server.create_server(host="0.0.0.0", port=0, allow_non_local=False)

    def test_rejects_untrusted_origin(self) -> None:
        status, headers, _ = self._req("/health", headers={"Origin": "https://evil.example"})
        self.assertEqual(status, 403)
        self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_rejects_missing_and_wrong_bearer_token(self) -> None:
        status_missing, _, _ = self._req("/logs")
        self.assertEqual(status_missing, 401)
        status_wrong, _, _ = self._req("/logs", headers={"Authorization": "Bearer wrong_token"})
        self.assertEqual(status_wrong, 401)

    def test_rejects_shell_injection_command(self) -> None:
        payload = json.dumps({"id": "bad_cmd", "command": "python3 bridge/sample_external_slam.py; echo pwn"}).encode()
        status, _, _ = self._req(
            "/algorithms/register",
            method="POST",
            data=payload,
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self.token}"},
        )
        self.assertEqual(status, 400)

    def test_end_to_end_real_subprocess_execution(self) -> None:
        auth = {
            "Authorization": f"Bearer {self.token}",
            "Origin": "http://localhost:3000",
        }

        # 1. Health check echoes trusted Origin (not wildcard *)
        st, hdrs, raw = self._req("/health", headers=auth)
        self.assertEqual(st, 200)
        self.assertEqual(hdrs.get("Access-Control-Allow-Origin"), "http://localhost:3000")

        # 2. Register real Python external subprocess algorithm
        reg = json.dumps(
            {
                "id": "ext_doppler_irls",
                "runtime": "python",
                "command": "python3 bridge/sample_external_slam.py",
            }
        ).encode()
        st, _, _ = self._req(
            "/algorithms/register",
            method="POST",
            data=reg,
            headers={**auth, "Content-Type": "application/json"},
        )
        self.assertEqual(st, 200)

        # 3. Start isolated subprocess session
        start = json.dumps({"pluginId": "ext_doppler_irls", "calibration": {"scanPeriodSec": 0.1}}).encode()
        st, _, raw = self._req(
            "/session/start",
            method="POST",
            data=start,
            headers={**auth, "Content-Type": "application/json"},
        )
        self.assertEqual(st, 200)
        sid = json.loads(raw)["sessionId"]

        # 4. Stream 40B binary FMCW frame and verify true Doppler IRLS velocity recovery
        frame_bin = pack_synthetic_fmcw_frame(frame_idx=1, vx_true=12.4, vy_true=-2.1, vz_true=0.5)
        st, _, raw = self._req(
            f"/session/{sid}/frame_bin",
            method="POST",
            data=frame_bin,
            headers={**auth, "Content-Type": "application/octet-stream"},
        )
        self.assertEqual(st, 200)
        res = json.loads(raw)
        self.assertTrue(res["ok"])
        self.assertEqual(res["pointCount"], 48)
        self.assertAlmostEqual(res["velocityBody"]["x"], 12.4, delta=0.15)
        self.assertAlmostEqual(res["velocityBody"]["y"], -2.1, delta=0.15)
        self.assertAlmostEqual(res["velocityBody"]["z"], 0.5, delta=0.15)
        self.assertAlmostEqual(res["pose"]["position"]["x"], 1.24, delta=0.05)

        # 5. Stop session cleanly and verify session table emptied
        st, _, _ = self._req(
            f"/session/{sid}/stop",
            method="POST",
            data=b"{}",
            headers={**auth, "Content-Type": "application/json"},
        )
        self.assertEqual(st, 200)
        self.assertNotIn(sid, bridge_server.SESSIONS)


if __name__ == "__main__":
    unittest.main()
