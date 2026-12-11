#!/usr/bin/env python3
"""
FMCW-Sim — Reference Doppler-only translational odometry worker.

Demonstrates the exact newline-delimited JSON stdin/stdout protocol executed by
bridge/bridge_server.py (shell=False). Performs real Cauchy-weighted IRLS Doppler
3D ego-velocity estimation + dead-reckoning pose integration using pure Python stdlib
(zero external pip dependencies). Orientation is fixed: this is NOT FMCW-LIO,
DICP, a six-DOF estimator, or a mapping/loop-closure implementation. IMU is
transported by the protocol but deliberately unused by this reference.
"""

import json
import math
import sys
from typing import List, Tuple


def solve_3x3(a: List[List[float]], b: List[float]) -> Tuple[float, float, float]:
    """Gaussian elimination with partial pivoting for 3x3 normal equations."""
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for col in range(3):
        piv = max(range(col, 3), key=lambda r: abs(m[r][col]))
        if abs(m[piv][col]) < 1e-9:
            return 0.0, 0.0, 0.0
        m[col], m[piv] = m[piv], m[col]
        div = m[col][col]
        for j in range(col, 4):
            m[col][j] /= div
        for r in range(3):
            if r != col:
                f = m[r][col]
                for j in range(col, 4):
                    m[r][j] -= f * m[col][j]
    return m[0][3], m[1][3], m[2][3]


def estimate_doppler_velocity_irls(points: List[List[float]]) -> Tuple[float, float, float, float]:
    """
    Estimate sensor ego-velocity v_ego in sensor frame from static radial Doppler measurements:
      v_doppler = -dot(u_i, v_ego)   (with positive radial velocity = moving away from sensor)
    Uses 6 iterations of Cauchy-weighted IRLS to reject dynamic targets.
    """
    obs = []
    for p in points:
        x, y, z, _intensity, doppler = p[0], p[1], p[2], p[3], p[4]
        r = math.sqrt(x * x + y * y + z * z)
        if r < 1.0 or not math.isfinite(doppler):
            continue
        obs.append((x / r, y / r, z / r, -doppler))

    if len(obs) < 6:
        return 0.0, 0.0, 0.0, 0.0

    vx = vy = vz = 0.0
    c = 0.35
    inliers = len(obs)

    for _ in range(6):
        ata = [[1e-4, 0.0, 0.0], [0.0, 1e-4, 0.0], [0.0, 0.0, 1e-4]]
        atb = [0.0, 0.0, 0.0]
        inliers = 0
        for ux, uy, uz, rhs in obs:
            res = ux * vx + uy * vy + uz * vz - rhs
            w = 1.0 / (1.0 + (res / c) ** 2)
            if abs(res) < 0.5:
                inliers += 1
            ata[0][0] += w * ux * ux
            ata[0][1] += w * ux * uy
            ata[0][2] += w * ux * uz
            ata[1][1] += w * uy * uy
            ata[1][2] += w * uy * uz
            ata[2][2] += w * uz * uz
            atb[0] += w * ux * rhs
            atb[1] += w * uy * rhs
            atb[2] += w * uz * rhs
        ata[1][0] = ata[0][1]
        ata[2][0] = ata[0][2]
        ata[2][1] = ata[1][2]
        vx, vy, vz = solve_3x3(ata, atb)

    return vx, vy, vz, inliers / max(1, len(obs))


def main() -> None:
    pose = {
        "position": {"x": 0.0, "y": 0.0, "z": 0.0},
        "quaternion": {"x": 0.0, "y": 0.0, "z": 0.0, "w": 1.0},
    }
    sign = 1.0

    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        msg = json.loads(line)
        cmd = msg.get("cmd")

        if cmd == "init":
            sign = -1.0 if msg.get('calibration', {}).get('dopplerSignConvention') == 'approaching_positive' else 1.0
            pose['position'] = {axis: 0.0 for axis in ('x', 'y', 'z')}
            print('Reference Doppler-only odometry: fixed orientation, no IMU fusion or map.', file=sys.stderr, flush=True)
            sys.stdout.write(json.dumps({"ok": True, "algorithm": "reference_doppler_translation", "usesImu": False}) + "\n")
            sys.stdout.flush()
            continue

        if cmd == "shutdown":
            sys.stdout.write(json.dumps({"ok": True}) + "\n")
            sys.stdout.flush()
            break

        if cmd == "frame":
            pts = [p[:] for p in msg.get('points', []) if len(p) < 13 or p[12] == 'fmcw_main']
            for point in pts:
                point[4] *= sign
            dt = float(msg['dt'])
            vx, vy, vz, inlier_ratio = estimate_doppler_velocity_irls(pts)
            pose["position"]["x"] += vx * dt
            pose["position"]["y"] += vy * dt
            pose["position"]["z"] += vz * dt
            sys.stdout.write(
                json.dumps(
                    {
                        "ok": True,
                        "pose": pose,
                        "velocityBody": {"x": vx, "y": vy, "z": vz},
                        "inlierRatio": inlier_ratio,
                    }
                )
                + "\n"
            )
            sys.stdout.flush()
            continue

        sys.stdout.write(json.dumps({"ok": False, "error": f"Unknown cmd {cmd}"}) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
