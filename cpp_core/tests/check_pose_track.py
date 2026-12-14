"""Independent SciPy check of the native time-stamped pose importer and dataset CLI."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation

FIXTURE = Path(__file__).resolve().parents[1] / "cli" / "example_poses.csv"


def read(file):
    return np.loadtxt(file, delimiter=",", skiprows=1, ndmin=2)


def reference():
    data = read(FIXTURE)
    quat = data[:, 4:]
    quat /= np.linalg.norm(quat, axis=1, keepdims=True)
    for i in range(1, len(quat)):
        if np.dot(quat[i], quat[i - 1]) < 0:
            quat[i] *= -1
    track = CubicSpline(data[:, 0], data[:, 1:], bc_type="natural", extrapolate=False)

    def state(t):
        pose, derivative = track(t), track(t, 1)
        q, dq = pose[:, 3:], derivative[:, 3:]
        # 2 Im(conj(q) dq) / |q|^2 removes the radial normalization derivative.
        omega = 2 * (q[:, 3:] * dq[:, :3] - dq[:, 3:] * q[:, :3]
                     - np.cross(q[:, :3], dq[:, :3])) / np.sum(q*q, axis=1, keepdims=True)
        return pose[:, :3], derivative[:, :3], track(t, 2)[:, :3], Rotation.from_quat(q), omega

    return state


def run(executable, threads, directory):
    def generate(name, *options, expect_success=True):
        target = directory / name
        cmd = [str(executable), "--out", str(target), *options]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if expect_success and result.returncode:
            raise RuntimeError(result.stderr)
        if not expect_success and (not result.returncode or target.exists() or "fmcw_dataset:" not in result.stderr):
            raise AssertionError(f"invalid arguments created data or lacked a diagnostic: {options}")
        return target

    get_state = reference()
    files = ("truth.csv", "poses.csv", "obs.csv", "tof.csv", "imu.csv", "trajectory.csv")
    pose_args = ["--trajectory-csv", str(FIXTURE)]
    for rate, sync in [(5, -.005), (10, 0.), (20, .005)]:
        args = [*pose_args, "--frames", str(6*rate//5), "--rate", str(rate), "--sync", str(sync),
                "--columns", "37", "--scene", "street"]
        path = generate(str(rate), *args)
        replay = generate(f"replay-{rate}", *args, "--threads", str(threads))
        for file in files:
            if (path / file).read_bytes() != (replay / file).read_bytes():
                raise AssertionError(f"{rate} Hz replay changed {file}")
        if (path / "trajectory.csv").read_bytes() != FIXTURE.read_bytes():
            raise AssertionError("input samples lost in export")
        cfg = json.loads((path / "config.json").read_text())
        if cfg["trajectory"] != "pose_csv" or cfg["speed_mps"] is not None:
            raise AssertionError("pose CSV mislabeled as constant-velocity")
        lever = np.array([0., 0., 1.65])
        np.testing.assert_array_equal(cfg["p_BL"], lever)
        poses, imu, gt = [read(path / f) for f in ("poses.csv", "imu.csv", "truth.csv")]
        if len(gt) < 100 or not np.isfinite(gt).all():
            raise AssertionError("insufficient or invalid static observations")
        np.testing.assert_array_equal(read(path / "obs.csv")[:, :-1], read(path / "tof.csv"))
        np.testing.assert_allclose(poses[:, 1], np.arange(6*rate//5)/rate, rtol=0, atol=1e-15)
        p, v, _, rot, _ = get_state(poses[:, 1])
        np.testing.assert_allclose(poses[:, 2:5], p, rtol=0, atol=1e-12)
        np.testing.assert_allclose(poses[:, 9:], v, rtol=0, atol=1e-12)
        np.testing.assert_allclose(Rotation.from_quat(poses[:, 5:9]).as_matrix(),
                                   rot.as_matrix(), rtol=0, atol=1e-12)
        np.testing.assert_allclose(imu[:, 0], np.arange(240)/200 + sync, rtol=0, atol=1e-15)
        _, _, a, rot, omega = get_state(imu[:, 0])
        specific = rot.inv().apply(a + [0., 0., 9.80665])
        np.testing.assert_allclose(imu[:, 1:4], specific, rtol=0, atol=1e-11)
        np.testing.assert_allclose(imu[:, 4:], omega, rtol=0, atol=1e-12)
        np.testing.assert_allclose(gt[:, 4], gt[:, 0]/rate + gt[:, 3] + sync, rtol=0, atol=1e-15)
        p, v, _, rot, omega = get_state(gt[:, 4])
        hits = p + rot.apply(gt[:, 5:8] + lever)
        v_lidar = v + rot.apply(np.cross(omega, lever))
        doppler = -np.sum(v_lidar * rot.apply(gt[:, 5:8]/gt[:, 8:9]), axis=1)
        np.testing.assert_allclose(gt[:, 10:13], hits, rtol=0, atol=1e-11)
        np.testing.assert_allclose(gt[:, 9], doppler, rtol=0, atol=1e-12)
        print(f"PASS {rate} Hz sync={sync:g} s rays_with_hits={len(gt)} IMU={len(imu)} "
              f"max_abs_doppler_mps={np.max(np.abs(gt[:, 9]-doppler)):.3g} "
              f"max_abs_specific_mps2={np.max(np.abs(imu[:, 1:4]-specific)):.3g} "
              f"threads=1/{threads} byte-identical")
    generate("short", *pose_args, "--frames", "16", expect_success=False)
    generate("conflict", *pose_args, "--trajectory", "slalom", expect_success=False)
    generated = generate("slalom", "--trajectory", "slalom", "--columns", "16")
    poses = read(generated / "poses.csv")
    if not np.all(np.ptp(poses[:, 2:8], axis=0) > .01):
        raise AssertionError("named trajectory did not excite all pose components")
    print("PASS slalom, invalid options and support checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("--threads", type=int, default=1)
    opts = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=Path.cwd()) as parent:
        run(opts.executable.resolve(), opts.threads, Path(parent))
