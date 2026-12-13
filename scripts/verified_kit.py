"""Offline Windows kit launcher, installed as run.py at the archive root."""
import argparse
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from threading import Thread
import webbrowser

ROOT = Path(__file__).resolve().parent
DEMO = ["--frames", "20", "--columns", "80", "--scene", "dynamic", "--level", "1",
        "--seed", "43", "--threads", "1", "--rate", "10", "--range-sigma", "0.02",
        "--doppler-sigma", "0.1", "--dropout", "0.03", "--correlation", "-0.35",
        "--outliers", "0.01", "--outlier-scale", "10"]


def check():
    lines = (ROOT / "SHA256SUMS").read_text("utf8").splitlines()
    for line in lines:
        digest, path = line.split("  ", 1)
        p = ROOT / path
        if not p.resolve().is_relative_to(ROOT) or hashlib.sha256(p.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Checksum mismatch: {path}")
    print(f"SHA-256 matched {len(lines)} files.", flush=True)
    subprocess.run([sys.executable, "-B", "docs/reliability/hand_check.py"], cwd=ROOT, check=True)


def generate(binary, dest, validator=ROOT / "validation"):
    # Avoid passing a Unicode installation path through the native narrow-argv parser.
    subprocess.run([binary.resolve(), "--out", "private", *DEMO], check=True, cwd=dest)
    sys.path.insert(0, str(validator))
    from verify import verify
    from blind import export
    report = verify(dest / "private")
    if not report["actor_hits"] or not report["observed"] < report["hits"]:
        raise ValueError("Missing dynamic returns or the dropout challenge")
    with (dest / "audit.json").open("x", encoding="utf8", newline="\n") as out:
        json.dump(report, out, indent=2, allow_nan=False)
        out.write("\n")
    a, b = (export(dest / "private", dest / "inputs" / name, sensor)
            for name, sensor in [("01", "fmcw"), ("02", "tof")])
    if a["points"] != b["points"] or a["sha256"]["imu.csv"] != b["sha256"]["imu.csv"]:
        raise ValueError("Unpaired observations or IMU")
    return report


def replay():
    import numpy
    import scipy
    print(f"NumPy {numpy.__version__}, SciPy {scipy.__version__}")
    (ROOT / "runs").mkdir(exist_ok=True)
    dest = Path(tempfile.mkdtemp(prefix="run-", dir=ROOT / "runs"))
    print(f"Run directory: {dest}", flush=True)
    report = generate(ROOT / "bin/fmcw_dataset.exe", dest)
    expected = json.loads((ROOT / "sample/audit.json").read_text("utf8"))
    if report["sha256"] != expected["sha256"]:
        raise ValueError("Numerical replay passed but native bytes differ from the bundled run")
    for sensor in ["01", "02"]:
        rel = Path("inputs", sensor, "manifest.json")
        if (dest / rel).read_bytes() != (ROOT / "sample" / rel).read_bytes():
            raise ValueError(f"Observation manifest mismatch for {sensor}")
    print(f"Verified {report['rays']} emissions, {report['observed']} measurements, "
          f"{report['imu']} IMU samples and both delivery manifests.", flush=True)

    # Pass only the observation file and public timing to the built-in example.
    # This demonstrates file interfaces. It is not OS-level isolation.
    inputs = dest / "inputs/01"
    cfg = json.loads((inputs / "config.json").read_text("utf8"))
    for mode in ("ols", "irls"):
        subprocess.run([sys.executable, "-B", ROOT / "research/estimate.py", inputs / "obs.csv",
                        dest / mode, "--mode", mode, "--frames", str(cfg["frames"]),
                        "--period", str(cfg["frame_period"])], cwd=inputs, check=True)
    sys.path.insert(0, str(ROOT / "research"))
    from native_io import rows, POSE
    from evaluate import pose_scores
    ref = rows(dest / "private/poses.csv", POSE)
    scores = {mode: pose_scores(ref, rows(dest / mode / "estimate.csv", POSE), lag=10)
              for mode in ("ols", "irls")}
    results = {"scope": "Synthetic, fixed orientation. Interface demonstration only.",
               "observations_identical": True, "poses": scores}
    with (dest / "scores.json").open("x", encoding="utf8") as out:
        json.dump(results, out, indent=2, allow_nan=False)
    print("Synthetic, fixed orientation only. See scores.json and audit.json in", dest)


class Static(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm"}

    def list_directory(self, path):
        self.send_error(404)


def web(port, launch):
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Static, directory=str(ROOT / "site")))
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"FMCW-Sim  {url}  (Ctrl+C to stop)", flush=True)
        if launch:
            Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action", choices=("check", "replay", "web"))
    p.add_argument("--port", type=int, default=38711)
    p.add_argument("--no-browser", action="store_true")
    args = p.parse_args()
    try:
        check()
        if args.action == "replay":
            replay()
        elif args.action == "web":
            web(args.port, not args.no_browser)
    except ImportError as error:
        sys.exit(f"{error}. For replay install numpy==1.26.4 scipy==1.13.1 on Python 3.11/3.12.")
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        sys.exit(f"FAILED: {error}. Check prerequisites and paths in README.txt.")
