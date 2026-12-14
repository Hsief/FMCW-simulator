"""Integration checks against a built fmcw_dataset. No synthetic substitute."""
import argparse
import csv
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np

from kit import digest, run
from native_io import IMU, OBS, TOF, TRUTH, rows


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def check(executable, threads, root):
    def generate(name, *args, success=True):
        dest = root / name
        process = subprocess.run([str(executable.resolve()), "--out", str(dest), *args],
                                 capture_output=True, text=True)
        if success:
            require(process.returncode == 0, process.stderr)
            print(name, process.stdout.strip())
        else:
            require(process.returncode != 0 and "fmcw_dataset:" in process.stderr,
                    f"expected a diagnostic for {args}")
        return dest

    rayfile = Path(__file__).with_name("example_rays.csv")
    custom = generate("custom", "--rays", str(rayfile), "--rate", "20", "--frames", "3",
                      "--sync", "0.005")
    gt = rows(custom / "truth.csv", TRUTH)
    table = rows(custom / "rays.csv", "dt_scan,ux,uy,uz,ring")
    np.testing.assert_array_equal(table, rows(rayfile, "dt_scan,ux,uy,uz,ring"))
    rays = np.tile(table, (3, 1))
    np.testing.assert_array_equal(gt[:, 1], np.tile(np.arange(4), 3))
    np.testing.assert_array_equal(gt[:, 2], rays[:, 4])
    np.testing.assert_allclose(gt[:, 4], gt[:, 0]/20 + rays[:, 0] + .005, rtol=0, atol=1e-15)
    np.testing.assert_allclose(gt[:, 8], -1.65/rays[:, 3], rtol=0, atol=1e-12)
    np.testing.assert_allclose(gt[:, 9], -5*rays[:, 1], rtol=0, atol=1e-12)
    np.testing.assert_allclose(gt[:, 10], gt[:, 4]*5 + gt[:, 5], rtol=0, atol=1e-12)
    np.testing.assert_allclose(gt[:, 12], 0, rtol=0, atol=1e-12)
    np.testing.assert_allclose(rows(custom / "imu.csv", IMU)[:, 0], np.arange(1, 31)/200,
                               rtol=0, atol=1e-15)
    report = run(custom, root / "scores")
    require(report["config"]["frame_period"] == .05, "custom sample rate ignored")
    require(abs(report["observations"]["irls_static_map"]["matched_hit_rmse_m"] - .025)
            < 1e-6, "wrong sign or unit in clock-offset map test")
    print("PASS custom scan, unsorted ray IDs, ground range, Doppler, emission, IMU and map")

    base = ("--scene", "dynamic", "--frames", "5", "--columns", "90", "--seed", "0")
    noisy = (*base, "--level", "1", "--dropout", ".2", "--imu-offset", ".002",
             "--accel-walk", ".001", "--gyro-sigma", ".001")
    raw = generate("ideal", *base)
    a = generate("noise", *noisy)
    b = generate("replay", *noisy, "--threads", str(threads))
    for file in ("truth.csv", "poses.csv", "actors.csv"):
        require(digest(raw / file) == digest(a / file), f"noise affected {file}")
    for file in ("obs.csv", "tof.csv", "truth.csv", "poses.csv", "actors.csv", "imu.csv"):
        require(digest(a / file) == digest(b / file), f"replay mismatch in {file}")
    require(digest(raw / "imu.csv") != digest(a / "imu.csv"), "IMU errors did not propagate")
    require(len(rows(a / "obs.csv", OBS)) < len(rows(raw / "obs.csv", OBS)), "missing dropout")
    np.testing.assert_array_equal(rows(a / "obs.csv", OBS)[:, :-1], rows(a / "tof.csv", TOF))
    truth = rows(a / "truth.csv", TRUTH)
    require(set(truth[truth[:, 14] == 1, 13]) == {1000000, 1000001}, "missing traffic")
    with (a / "actors.csv").open() as stream:
        for state in csv.DictReader(stream):
            t = float(state["t"])
            x0 = 16 if int(state["object_id"]) == 1000000 else 11
            require(abs(float(state["x"]) - x0 - t*float(state["vx"])) < 1e-12,
                    "inconsistent actor position")
    print(f"PASS paired observations, immutable references, actor metadata, replay 1 vs {threads} threads")

    tunnel = generate("axial", "--scene", "tunnel", "--frames", "2", "--columns", "32")
    geom = rows(tunnel / "truth.csv", TRUTH)
    np.testing.assert_allclose(geom[geom[:, 0] == 0, 5:10], geom[geom[:, 0] == 1, 5:10],
                               rtol=0, atol=1e-11)
    for pattern in ("grid", "risley"):
        path = generate(pattern, "--frames", "2", "--columns", "32", "--pattern", pattern,
                        "--rate", "120")
        require(len(rows(path / "obs.csv", OBS)) > 0, f"no returns from {pattern}")
        require(json.loads((path / "config.json").read_text())["rays_per_frame"] == 512,
                "wrong point count in config")
    print("PASS tunnel axial invariance, grid and Risley")

    invalid = [("--frames", "0"), ("--rate", "121"), ("--rate", "0"), ("--threads", "-1"),
               ("--level", "0", "--dropout", ".1"), ("--level", "1", "--correlation", "-1.1"),
               ("--level", "1", "--range-sigma", "nan"), ("--frames", "1", "--frames", "2"),
               ("--rays", str(rayfile), "--columns", "1"), ("--rays", str(rayfile), "--rate", "25")]
    for flags in invalid:
        generate("bad", *flags, success=False)
        require(not (root / "bad").exists(), "invalid parameters created a dataset")
    saved = digest(a / "obs.csv")
    generate("noise", success=False)
    require(digest(a / "obs.csv") == saved, "existing dataset changed")
    print("PASS invalid options, t==period rejection and output protection")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("--threads", type=int, default=1)
    args = parser.parse_args()
    with TemporaryDirectory(dir=Path.cwd()) as tmp:
        check(args.executable, args.threads, Path(tmp))
