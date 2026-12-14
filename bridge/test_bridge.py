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
import tempfile
import time
from pathlib import Path
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bridge_server  # noqa: E402
import run_dataset  # noqa: E402
from protocol import clean_frame, validate_pose  # noqa: E402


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
        cls.repo_root = repo_root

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

    def _start_worker(self, command: str, calibration: dict = None) -> str:
        auth = {'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json'}
        pid = f'test_{time.time_ns()}'
        st, _, raw = self._req('/algorithms/register', 'POST', json.dumps({'id': pid, 'command': command}).encode(), auth)
        self.assertEqual(st, 200, raw)
        st, _, raw = self._req('/session/start', 'POST', json.dumps({'pluginId': pid, 'calibration': calibration or {'scanPeriodSec': 0.1}}).encode(), auth)
        self.assertEqual(st, 200, raw)
        return json.loads(raw)['sessionId']

    def _stop_worker(self, sid: str) -> None:
        self._req(f'/session/{sid}/stop', 'POST', b'{}', {'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json'})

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

    def test_health_rejects_incorrect_supplied_token(self) -> None:
        self.assertEqual(self._req("/health", headers={"Authorization": "Bearer wrong_token"})[0], 401)
        self.assertEqual(self._req("/health")[0], 200)

    def test_offline_calibration_export_and_archive_checks(self) -> None:
        import argparse
        calibration = {"scanPeriodSec": 0.125, "dopplerSignConvention": "approaching_positive"}
        archive = {"format": "fmcw-sim-dataset", "schemaVersion": 2,
                   "metadata": {"frameCount": 1, "totalPoints": 0},
                   "frames": [{"frameIndex": 0, "timestamp": 0, "points": [], "imuSamples": []}]}
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "input.json"
            override = Path(directory) / "calibration.json"
            target = Path(directory) / "output.tum"
            source.write_text(json.dumps(archive))
            override.write_text(json.dumps({"calibration": calibration, "imu": {"timeOffsetSec": 0.002}}))
            args = argparse.Namespace(input=str(source), output=str(target), calibration=str(override),
                                      command=None, exec_dir=self.repo_root, working_dir=".")
            self.assertEqual(run_dataset.run(args)["calibration"], calibration)
            override.write_text("{}")
            with self.assertRaisesRegex(ValueError, "no recognized"):
                run_dataset.run(args)
            archive["metadata"]["integrity"] = {"hasDoppler": False}
            source.write_text(json.dumps(archive))
            with self.assertRaisesRegex(ValueError, "requires Doppler"):
                run_dataset.run(args)
            archive["metadata"]["totalPoints"] = 1
            source.write_text(json.dumps(archive))
            with self.assertRaisesRegex(ValueError, "totalPoints"):
                run_dataset.read_archive(source)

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

    def test_full_json_and_binary_measurements_reach_real_worker(self) -> None:
        probe = '''import json, sys
for raw in sys.stdin:
    m = json.loads(raw)
    if m['cmd'] == 'shutdown': break
    if m['cmd'] == 'init':
        print(json.dumps({'ok': True}), flush=True); continue
    p = m['points'][0]
    assert p[6] == '1700000000123456789'
    assert abs(p[7] - 0.021) < 1e-6 and abs(p[8] - 0.032) < 1e-6
    assert len(m['imuSamples']) == 2
    assert m['imuSamples'][0]['timestampNs'] == '1700000000123000001'
    assert m['imuSamples'][1]['sensorId'] == 'imu_aux'
    assert m['calibration']['gravity'] == 9.81
    assert 'referencePose' not in m and 'truth' not in m
    assert m['timestamp'] == 12.5 and m['dt'] == 0
    print('diagnostic text stays on stderr', file=sys.stderr, flush=True)
    print(json.dumps({'ok':True, 'pose':{'position':{'x':m['imuSamples'][0]['accel']['x'],'y':0,'z':0}, 'quaternion':{'x':0,'y':0,'z':0,'w':1}}}), flush=True)
'''
        sample = {'timestamp': 1_700_000_000.123, 'timestampNs': '1700000000123000001',
                  'accel': {'x': 3.25, 'y': 0, 'z': 9.81}, 'gyro': {'x': 0, 'y': 0, 'z': 0.5}}
        point = {'x': 10, 'y': 1, 'z': 2, 'intensity': 0.7, 'doppler': -2, 'ring': 7,
                 'rangeStd': 0.021, 'dopplerStd': 0.032, 'timestamp': 1_700_000_000.1234567,
                 'timestampNs': '1700000000123456789', 'timeOffset': 0.002, 'sensorId': 'fmcw_main',
                 'objectId': 'MUST_NOT_REACH_WORKER'}
        frame = {'frameIndex': 3, 'timestamp': 12.5, 'dt': 0, 'points': [point],
                 'imuSamples': [sample, {**sample, 'sensorId': 'imu_aux'}], 'referencePose': {'secret': 1}}
        with tempfile.TemporaryDirectory(dir=self.repo_root, prefix='bridge_test_') as directory:
            script = Path(directory) / 'probe.py'; script.write_text(probe)
            for mode in ('json', 'binary'):
                sid = self._start_worker(f'python3 "{script.as_posix()}"', {'scanPeriodSec': 0.1, 'gravity': 9.81})
                try:
                    if mode == 'json':
                        content_type = 'application/json'; endpoint = 'frame'; payload = json.dumps(frame).encode()
                    else:
                        content_type = 'application/x-fmcw-frame-with-metadata'; endpoint = 'frame_bin'
                        meta = json.dumps({'protocolVersion': 2, 'timestamp': 12.5, 'dt': 0,
                                           'imuSamples': frame['imuSamples'], 'pointTimeOffsets': [0.002], 'pointSensorIds': ['fmcw_main']}).encode()
                        cloud = struct.pack(bridge_server.HEADER_FMT, bridge_server.MAGIC, 3, 1, 1)
                        cloud += struct.pack(bridge_server.POINT_FMT, 10, 1, 2, .7, -2, .021, .032, 7, 1700000000123456789)
                        payload = struct.pack('<I', len(meta)) + meta + cloud
                    st, _, raw = self._req(f'/session/{sid}/{endpoint}', 'POST', payload,
                                          {'Authorization': f'Bearer {self.token}', 'Content-Type': content_type})
                    self.assertEqual(st, 200, raw)
                    self.assertEqual(json.loads(raw)['pose']['position']['x'], 3.25)
                    self.assertEqual(json.loads(raw)['imuCount'], 2)
                finally:
                    self._stop_worker(sid)

    def test_rejects_inconsistent_time_and_legacy_imu_count(self) -> None:
        sid = self._start_worker('python3 bridge/sample_external_slam.py')
        auth = {'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json'}
        frame = {'frameIndex': 0, 'timestamp': 10, 'dt': .1, 'points': [], 'imuSamples': []}
        try:
            self.assertEqual(self._req(f'/session/{sid}/frame', 'POST', json.dumps(frame).encode(), auth)[0], 400)
            frame['dt'] = 0
            self.assertEqual(self._req(f'/session/{sid}/frame', 'POST', json.dumps(frame).encode(), auth)[0], 200)
            frame.update(frameIndex=1, timestamp=10.25, dt=0.1)
            self.assertEqual(self._req(f'/session/{sid}/frame', 'POST', json.dumps(frame).encode(), auth)[0], 400)
            st, _, _ = self._req(f'/session/{sid}/frame_bin', 'POST', pack_synthetic_fmcw_frame(1, 1, 0, 0),
                                 {**auth, 'Content-Type': 'application/octet-stream', 'X-Imu-Count': '2'})
            self.assertEqual(st, 400)
        finally:
            self._stop_worker(sid)

    def test_timeout_terminates_worker_and_removes_session(self) -> None:
        code = "import sys,json,time\nfor line in sys.stdin:\n m=json.loads(line)\n if m['cmd']=='init': print('{\"ok\":true}',flush=True)\n else: time.sleep(20)\n"
        with tempfile.TemporaryDirectory(dir=self.repo_root, prefix='bridge_test_') as directory:
            script = Path(directory) / 'slow.py'; script.write_text(code)
            sid = self._start_worker(f'python3 "{script.as_posix()}"')
            worker = bridge_server.SESSIONS[sid]['worker']
            old_timeout = bridge_server.FRAME_TIMEOUT_SEC
            bridge_server.FRAME_TIMEOUT_SEC = .1
            try:
                frame = {'frameIndex': 0, 'timestamp': 0, 'dt': 0, 'points': [], 'imuSamples': []}
                st, _, _ = self._req(f'/session/{sid}/frame', 'POST', json.dumps(frame).encode(),
                                     {'Authorization': f'Bearer {self.token}', 'Content-Type': 'application/json'})
                self.assertEqual(st, 504)
                self.assertNotIn(sid, bridge_server.SESSIONS)
                self.assertIsNotNone(worker.proc.poll())
            finally:
                bridge_server.FRAME_TIMEOUT_SEC = old_timeout
                self._stop_worker(sid)

    def test_invalid_quaternion_and_binary_version_rejected(self) -> None:
        with self.assertRaises(ValueError):
            validate_pose({'position': {'x': 0, 'y': 0, 'z': 0}, 'quaternion': {'x': 0, 'y': 0, 'z': 0, 'w': 0}})
        payload = bytearray(pack_synthetic_fmcw_frame(0, 1, 0, 0)); struct.pack_into('<I', payload, 12, 9)
        with self.assertRaises(ValueError):
            bridge_server.decode_binary_lidar_frame(bytes(payload))

    def test_offline_v2_archive_uses_full_sequence_and_actual_intervals(self) -> None:
        import argparse
        _, _, binary_pts = bridge_server.decode_binary_lidar_frame(pack_synthetic_fmcw_frame(0, 2, -.5, .2))
        points = [{'x': p[0], 'y': p[1], 'z': p[2], 'intensity': p[3], 'doppler': p[4], 'rangeStd': p[5],
                   'dopplerStd': p[6], 'ring': p[7], 'timestampNs': str(p[8]), 'timestamp': p[8] / 1e9} for p in binary_pts]
        # More than the former viewport cap, and intentionally nonuniform frame intervals.
        stamps = [10 + i * .125 + (i % 2) * .025 for i in range(365)]
        archive = {'format': 'fmcw-sim-dataset', 'schemaVersion': 2,
                   'metadata': {'frameCount': len(stamps), 'calibration': {'scanPeriodSec': .1, 'dopplerSignConvention': 'approaching_negative'}},
                   'frames': [{'frameIndex': i, 'timestamp': stamp, 'points': points, 'imuSamples': [],
                               'referencePose': {'secret': 'must not seed worker'}} for i, stamp in enumerate(stamps)]}
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'sequence.fmcw4d.json'; source.write_text(json.dumps(archive))
            target = Path(directory) / 'estimate.tum'
            report = run_dataset.run(argparse.Namespace(input=str(source), output=str(target), calibration=None,
                                                        command=None, exec_dir=self.repo_root, working_dir='.'))
            rows = [list(map(float, line.split())) for line in target.read_text().splitlines() if not line.startswith('#')]
            self.assertEqual(report['processedFrames'], 365)
            self.assertEqual(len(rows), 365)
            self.assertAlmostEqual(rows[0][1], 0)
            self.assertAlmostEqual(rows[-1][1], (stamps[-1] - stamps[0]) * 2, delta=.3)
            self.assertEqual(len(report['sourceFileSha256']), 64)
            self.assertTrue(target.with_suffix('.tum.run.json').exists())


if __name__ == "__main__":
    unittest.main()
