"""Independent metric ray oracle for the three analytic native CLI sites.

No native data, scene loader, mesh, BVH or recorded hit is read here.
The prescribed geometry and identifier convention are documented in SCENE.md.
"""
import math
from numbers import Integral

import numpy as np


_NEAR, _FAR = .05, 300.
_CHUNK = 8192


def _slab(o, d, lo, hi):
    """Unclipped ray parameter interval inside a closed, axis-aligned box."""
    enter = np.full(len(o), -np.inf)
    leave = np.full(len(o), np.inf)
    for k in range(3):
        p, u = o[:, k], d[:, k]
        moving = u != 0
        a = np.divide(lo[k] - p, u, out=np.full(len(p), -np.inf), where=moving)
        b = np.divide(hi[k] - p, u, out=np.full(len(p), np.inf), where=moving)
        np.maximum(enter, np.minimum(a, b), out=enter)
        np.minimum(leave, np.maximum(a, b), out=leave)
        leave[(~moving) & ((p < lo[k]) | (p > hi[k]))] = -np.inf
    return enter, leave


def _plane_distance(numerator, denominator):
    # Parallel and coplanar rays have no unique transverse intersection.
    return np.divide(numerator, denominator, out=np.zeros_like(denominator),
                     where=denominator != 0)


def _chunk(scene, t, o, d, left, right):
    n = len(t)
    x, y, z = o.T
    dx, dy, dz = d.T
    distance = np.full(n, np.inf)
    object_id = np.zeros(n, dtype=np.int64)
    all_rays = np.arange(n)

    def offer(ids, r, valid, label):
        earlier = (r < distance[ids]) | ((r == distance[ids]) & (label < object_id[ids]))
        take = valid & earlier & (r >= _NEAR) & (r <= _FAR)
        if take.any():
            selected = ids[take]
            distance[selected] = r[take]
            object_id[selected] = label

    def box(ids, origin, direction, lo, hi, label):
        a, b = _slab(origin, direction, lo, hi)
        # If the origin or near gate is inside, the next visible face is
        # the *exit*. Clamping the distance to the near gate fabricates hits.
        offer(ids, np.where(a >= _NEAR, a, b), a <= b, label)

    def axial(r):
        at_x = x + r*dx
        return (left <= at_x) & (at_x <= right)

    r = _plane_distance(-z, dz)
    offer(all_rays, r, axial(r) & (np.abs(y + r*dy) <= 12), 1)
    if scene == "tunnel":
        seam = {}
        for wall in (-5.5, 5.5):
            r = _plane_distance(wall - y, dy)
            h = z + r*dz
            valid = axial(r) & (0 <= h) & (h <= 2.8)
            offer(all_rays, r, valid, 2)
            seam[0 if wall > 0 else 23] = (valid & (h == 2.8), r)

        # Unit-circle coordinates in the elliptical cross section. The
        # chord for sector k has a fixed normal and finite tangent span.
        a, b = y / 5.5, (z - 2.8) / 3.4
        u, v = dy / 5.5, dz / 3.4
        half = math.pi/48
        for k in range(24):
            angle = (2*k+1)*half
            c, s = math.cos(angle), math.sin(angle)
            r = _plane_distance(math.cos(half) - (c*a+s*b), c*u+s*v)
            if k in seam:
                # At a shared side/roof endpoint use the side's parameter
                # for both surfaces, avoiding a trigonometric rounding tie.
                common, side_r = seam[k]
                r = np.where(common, side_r, r)
            along = -s*(a+r*u) + c*(b+r*v)
            offer(all_rays, r, axial(r) & (np.abs(along) <= math.sin(half)+2e-15), 3)
    else:
        if scene == "dynamic":
            # Back-project each ray into its actor's translating coordinate
            # system. The oncoming car reverses the asymmetric roof limits.
            for label, cx, cy, rear, front in (
                (1000000, 16 - 4*t, 3.5, -1.45, 1.35),
                (1000001, 11 + 5.8*t, 0., -1.35, 1.45),
            ):
                relative = np.column_stack((x-cx, y-cy, z))
                box(all_rays, relative, d, (-2.25, -.9, .12), (2.25, .9, 1.02), label)
                box(all_rays, relative, d, (rear, -.8, 1.02), (front, .8, 1.68), label)
        box(all_rays, o, d, (left, -8, 0), (right, -3.6, .15), 4)
        box(all_rays, o, d, (left, 6.1, 0), (right, 9, .15), 5)
        _street(o, d, right, distance, box)

    velocity = np.zeros_like(o)
    velocity[object_id == 1000000, 0] = -4.
    velocity[object_id == 1000001, 0] = 5.8
    return distance, object_id, velocity


def _street(o, d, right, best, box):
    # Direct index formula. Each negative-side block has a shop and pole,
    # plus a car unless k is divisible by three. The positive row follows.
    n_negative = math.floor((right+312)/13) + 1
    positive_id = 10 + 2*n_negative + (2*n_negative)//3
    min_x, max_x = o[:, 0].min() - _FAR, o[:, 0].max() + _FAR
    for sign, start, base_y, lamp, low_y, high_y in (
        (-1, -312, -6.5, -3.94, -8.3, -1.7),
        (1, -308, 8.3, 6.45, 6., 10.1),
    ):
        # A conservative block envelope includes the protruding post and
        # the whole car. It is a culling volume, never a reflecting surface.
        first = max(0, math.ceil((min_x-start-12)/13))
        last = math.floor((min(max_x+.065, right)-start)/13)
        for k in range(first, last+1):
            x = start + 13*k
            a, b = _slab(o, d, (x-.07, low_y, .13), (x+12.01, high_y, 15.6))
            ids = np.flatnonzero((a <= b) & (b >= _NEAR) & (a <= _FAR) & (a <= best))
            if not len(ids):
                continue
            local_o, local_d = o[ids], d[ids]
            label = 10 + 2*k + (2*k)//3 if sign < 0 else positive_id + 2*k
            y = base_y + sign*(.3*(k % 3))
            roof = (9.7, 6.8, 15.5, 12.6)[k % 4]
            box(ids, local_o, local_d, (x, y-1.1, .15), (x+12, y+1.1, roof), label)
            post = y-sign*1.18
            for bay in range(4):
                u = x + 3.8*bay
                box(ids, local_o, local_d, (u, post-.18, .15), (u+.45, post+.18, 3.25), label)
            awning = y-sign*1.6
            box(ids, local_o, local_d, (x, awning-.6, 3.2), (x+12, awning+.6, 3.45), label)
            box(ids, local_o, local_d, (x-.065, lamp-.065, .15), (x+.065, lamp+.065, 5.5), label+1)
            if sign < 0 and k % 3:
                box(ids, local_o, local_d, (x+2, -3.43, .14), (x+6.4, -1.72, .94), label+2)
                box(ids, local_o, local_d, (x+2.8, -3.34, .94), (x+5.5, -1.81, 1.52), label+2)


def first_hit(scene: str, frames: int, rate: float, t, origins, directions):
    """Return first distance, integer object ID and target world velocity.

    t is absolute emission time, including any clock offset, in seconds.
    Inputs have shapes (N,), (N,3), (N,3), with world-frame unit directions.
    The closed range gate is [0.05, 300] metres. Misses are (+inf, 0, [0,0,0]).
    """
    if scene not in ("street", "dynamic", "tunnel"):
        raise ValueError("expected street, dynamic or tunnel")
    if not isinstance(frames, Integral) or not 1 <= frames <= 100000 or not 1 <= rate <= 120:
        raise ValueError("invalid native run length or scan rate")
    t, o, d = (np.asarray(a, dtype=np.float64) for a in (t, origins, directions))
    if t.ndim != 1 or o.shape != (len(t), 3) or d.shape != o.shape:
        raise ValueError("expected (N,), (N,3), (N,3)")
    if not all(np.isfinite(a).all() for a in (t, o, d)):
        raise ValueError("non-finite input")
    if np.any(np.abs(np.einsum('ij,ij->i', d, d)-1) > 1e-12):
        raise ValueError("directions must have unit length")
    r = np.empty(len(t))
    ids = np.empty(len(t), dtype=np.int64)
    v = np.empty_like(o)
    for i in range(0, len(t), _CHUNK):
        sl = slice(i, i+_CHUNK)
        r[sl], ids[sl], v[sl] = _chunk(scene, t[sl], o[sl], d[sl], -310., 310.+5.*frames/rate)
    return r, ids, v
