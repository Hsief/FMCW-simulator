"""HTTP protocol regression tests without a listening socket.

Run separately with python -B bridge/test_inprocess.py -v.
The stdlib client serializes HTTP and parses the response. BridgeHandler
receives the actual wire bytes and starts the real NDJSON workers. This
suite cannot certify TCP, browser networking or concurrent server threads.
Keep running test_bridge.py on a host that allows loopback.
"""

import http.client
import io
import json
from pathlib import Path
import secrets
import shlex
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bridge_server as bridge  # noqa: E402
import test_bridge as original  # noqa: E402


class _Endpoint:
    """Socket-like byte streams for one request followed by one response."""

    def __init__(self, incoming: bytearray, outgoing: bytearray):
        self.incoming = incoming
        self.outgoing = outgoing

    def sendall(self, data):
        self.outgoing.extend(data)

    def makefile(self, mode, buffering=-1):
        if mode != "rb":
            raise ValueError("The in-memory HTTP reader expects binary input")
        return io.BytesIO(self.incoming)

    def close(self):
        self.incoming.clear()
        self.outgoing.clear()


class TestInProcessBridge(original.TestHardenedBridge):
    """Reuse the original requests and assertions with a byte-stream transport."""

    @classmethod
    def setUpClass(cls):
        sandbox = tempfile.TemporaryDirectory(prefix="fmcw-bridge-")
        cls.addClassCleanup(sandbox.cleanup)
        cls.repo_root = sandbox.name
        folder = Path(sandbox.name) / "bridge"
        folder.mkdir()
        shutil.copyfile(Path(__file__).with_name("sample_external_slam.py"),
                        folder / "sample_external_slam.py")
        cls.token = secrets.token_urlsafe(24)
        # Isolate process-wide bridge state from any adjacent unittest suite.
        for name, value in {
            "AUTH_TOKEN": cls.token,
            "EXEC_ROOT_DIR": cls.repo_root,
            "DATA_ROOT_DIR": cls.repo_root,
            "REGISTERED_ALGORITHMS": {},
            "SESSIONS": {},
            "SERVER_LOGS": [],
        }.items():
            cls.addClassCleanup(setattr, bridge, name, getattr(bridge, name))
            setattr(bridge, name, value)
        cls.addClassCleanup(bridge.cleanup_all_sessions)

    @classmethod
    def tearDownClass(cls):
        # No ThreadingHTTPServer was created. Class cleanups reap all workers
        # before restoring the module configuration and removing the fixtures.
        pass

    def _start_worker(self, command, calibration=None):
        # The original tests interpolate absolute temporary script paths.
        # Format these two fixtures for the bridge's POSIX shlex contract,
        # including drive letters, backslashes and spaces on Windows.
        if command.startswith("python3 "):
            script = Path(command[len("python3 "):])
            if script.is_absolute() and script.name in {"probe.py", "slow.py"}:
                command = "python3 " + shlex.quote(script.relative_to(self.repo_root).as_posix())
        return super()._start_worker(command, calibration)

    def _req(self, path, method="GET", data=None, headers=None):
        request, response = bytearray(), bytearray()
        client = http.client.HTTPConnection("localhost")
        client.auto_open = False
        client.sock = _Endpoint(response, request)
        try:
            client.request(method, path, body=data, headers=headers or {})
            bridge.BridgeHandler(_Endpoint(request, response), ("127.0.0.1", 0), None)
            with client.getresponse() as reply:
                body = reply.read()
                if reply.status != 204:
                    self.assertEqual(reply.getheader("Content-Type"), "application/json")
                    self.assertEqual(int(reply.getheader("Content-Length")), len(body))
                return reply.status, dict(reply.getheaders()), body
        finally:
            client.close()

    def test_preflight_and_payload_limit(self):
        origin = "http://localhost:3000"
        status, headers, body = self._req("/session/start", "OPTIONS", headers={
            "Origin": origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Private-Network": "true",
        })
        self.assertEqual((status, body), (204, b""))
        self.assertEqual(headers["Access-Control-Allow-Origin"], origin)
        self.assertEqual(headers["Access-Control-Allow-Private-Network"], "true")
        status, _, _ = self._req("/session/start", "POST", headers={
            "Authorization": f"Bearer {self.token}",
            "Content-Length": str(bridge.MAX_BODY_BYTES + 1),
        })
        self.assertEqual(status, 413)

    def test_invalid_frame_does_not_advance_worker(self):
        sid = self._start_worker("python3 bridge/sample_external_slam.py")
        worker = bridge.SESSIONS[sid]["worker"]
        self.addCleanup(worker.close)
        headers = {"Authorization": f"Bearer {self.token}",
                   "Content-Type": "application/octet-stream"}

        def submit(payload):
            return self._req(f"/session/{sid}/frame_bin", "POST", payload, headers)

        first = original.pack_synthetic_fmcw_frame(1, 2, -0.5, 0.2)
        second = original.pack_synthetic_fmcw_frame(2, 2, -0.5, 0.2)
        self.assertEqual(submit(first)[0], 200)
        self.assertEqual(submit(first)[0], 400)  # duplicate timestamp
        self.assertEqual(submit(second[:-1])[0], 400)  # truncated frame
        status, _, body = submit(second)
        self.assertEqual(status, 200, body)
        self.assertEqual(bridge.SESSIONS[sid]["frameCount"], 2)
        self.assertAlmostEqual(json.loads(body)["pose"]["position"]["x"], 0.4, delta=0.005)
        self._stop_worker(sid)
        self.assertNotIn(sid, bridge.SESSIONS)
        self.assertIsNotNone(worker.proc.poll())
        self.assertEqual(submit(second)[0], 404)


if __name__ == "__main__":
    unittest.main()
