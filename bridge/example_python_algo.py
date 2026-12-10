#!/usr/bin/env python3
"""
Runnable Python Example Algorithm Adapter for FMCW-SLAM Studio Local Bridge.
Implements pure-Python Cauchy IRLS radial Doppler 3D ego-velocity estimation:
  u_i . v_ego = -v_d,i
Can also be invoked standalone on an exported PCD v0.7 file for offline verification.
"""

import math
import sys
from typing import List, Tuple


def solve_3x3(A: List[List[float]], b: List[float]) -> Tuple[float, float, float]:
    M = [A[r][:] + [b[r]] for r in range(3)]
    for col in range(3):
        piv = max(range(col, 3), key=lambda r: abs(M[r][col]))
        M[col], M[piv] = M[piv], M[col]
        if abs(M[col][col]) < 1e-10:
            return (0.0, 0.0, 0.0)
        inv = 1.0 / M[col][col]
        for j in range(col, 4):
            M[col][j] *= inv
        for r in range(3):
            if r != col:
                f = M[r][col]
                for j in range(col, 4):
                    M[r][j] -= f * M[col][j]
    return (M[0][3], M[1][3], M[2][3])


def estimate_doppler_velocity_irls(points: List[Tuple], iters: int = 8, delta: float = 0.25) -> Tuple[float, float, float]:
    """points tuple format: (x, y, z, intensity, doppler, rangeStd, dopplerStd, ring, timestampNs)"""
    vx, vy, vz = 0.0, 0.0, 0.0
    rays = []
    for pt in points:
        x, y, z, _i, vd = pt[0], pt[1], pt[2], pt[3], pt[4]
        r = math.sqrt(x * x + y * y + z * z)
        if r > 0.3:
            rays.append((x / r, y / r, z / r, vd))
    if len(rays) < 6:
        return (0.0, 0.0, 0.0)

    for _ in range(iters):
        H = [[1e-4, 0.0, 0.0], [0.0, 1e-4, 0.0], [0.0, 0.0, 1e-4]]
        g = [0.0, 0.0, 0.0]
        for ux, uy, uz, vd in rays:
            res = ux * vx + uy * vy + uz * vz + vd
            w = 1.0 / (1.0 + (res / delta) ** 2)
            H[0][0] += w * ux * ux
            H[0][1] += w * ux * uy
            H[0][2] += w * ux * uz
            H[1][1] += w * uy * uy
            H[1][2] += w * uy * uz
            H[2][2] += w * uz * uz
            g[0] -= w * ux * res
            g[1] -= w * uy * res
            g[2] -= w * uz * res
        H[1][0], H[2][0], H[2][1] = H[0][1], H[0][2], H[1][2]
        dvx, dvy, dvz = solve_3x3(H, g)
        vx += dvx
        vy += dvy
        vz += dvz
        if math.sqrt(dvx * dvx + dvy * dvy + dvz * dvz) < 1e-4:
            break
    return (vx, vy, vz)


if __name__ == "__main__":
    if len(sys.argv) > 1:
        pts = []
        with open(sys.argv[1], "r", encoding="utf-8") as f:
            reading = False
            for line in f:
                if line.startswith("DATA"):
                    reading = True
                    continue
                if reading and line.strip():
                    c = line.split()
                    if len(c) >= 6:
                        pts.append((float(c[0]), float(c[1]), float(c[2]), float(c[3]), float(c[4]), 0.02, 0.04, 0, int(float(c[5]) * 1e9)))
        vel = estimate_doppler_velocity_irls(pts)
        print(f"Estimated body ego-velocity [m/s]: vx={vel[0]:.4f}, vy={vel[1]:.4f}, vz={vel[2]:.4f} (from {len(pts)} pts)")
    else:
        print("Usage: python3 bridge/example_python_algo.py <exported_frame.pcd>")
