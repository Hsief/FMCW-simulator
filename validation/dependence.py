"""Angular and inter-scan dependence of radial residuals in sensor coordinates.

Construct pair indices once from geometry and reuse for all channels and seeds.
These are directed sample pairs, not independent replicates or tracks of the
same scatterer. Neighboring beams may also be close in acquisition time.
"""
from dataclasses import dataclass

import numpy as np
from scipy.spatial import cKDTree


LIMIT = 0.5  # m/s, strict exceedance for tails, symmetric clip for correlation
# Include exact angle boundaries after unit normalization and chord rounding.
ROUNDING = 8 * np.finfo(float).eps
NEAR = 2 * np.sin(np.deg2rad(1.) / 2) + ROUNDING
FAR = 2 * np.sin(np.deg2rad(20.) / 2) - ROUNDING


@dataclass(frozen=True)
class Pairs:
    shape: tuple
    groups: dict


def make_pairs(u):
    """u[consecutive scan, sampled return, xyz], unit vectors in local frames.

    Compare the closest other sampled direction within 1 degree to a distant
    control. Draw one uniform index per source within its frame, discard
    separations <20 degrees without drawing replacements. For lag1 use the
    closest sampled direction in the next frame within 1 degree. Targets may
    repeat. Exact distance ties follow the single-threaded cKDTree query.
    """
    u = np.asarray(u, dtype=float)
    if u.ndim != 3 or u.shape[-1] != 3 or min(u.shape[:2]) < 2:
        raise ValueError("expected at least two frames and two returns per frame")
    lengths = np.linalg.norm(u, axis=2, keepdims=True)
    if not np.allclose(lengths, 1., rtol=0., atol=1e-6):
        raise ValueError("expected finite unit directions")
    u = u / lengths
    n = u.shape[1]
    rng = np.random.Generator(np.random.PCG64(20261213))
    rows = np.arange(n)
    groups = dict(near=[], far=[], lag1=[])
    for i, scan in enumerate(u):
        tree = cKDTree(scan)
        # Unit chord length is monotone in angle. With coincident rays the
        # first returned element may already be distinct from the source.
        d, j = tree.query(scan, k=2)
        choice = (j[:, 0] == rows).astype(int)
        ok = d[rows, choice] <= NEAR
        start = i * n
        groups["near"].append((start + rows[ok], start + j[rows, choice][ok]))

        j = rng.integers(0, n, size=n)
        ok = np.linalg.norm(scan - scan[j], axis=1) >= FAR
        groups["far"].append((start + rows[ok], start + j[ok]))
        if i:
            d, j = tree.query(u[i-1])
            ok = d <= NEAR
            groups["lag1"].append((start - n + rows[ok], start + j[ok]))
    return Pairs(u.shape[:2], {key: np.hstack(parts) for key, parts in groups.items()})


def _checked(pairs, data):
    x = np.asarray(data, dtype=float)
    if x.shape != pairs.shape or not np.isfinite(x).all():
        raise ValueError("one finite scalar per sampled direction required")
    return x


def separations(pairs, t):
    """Median absolute point-time gaps (ms). Supply common-epoch seconds."""
    t = _checked(pairs, t)
    if np.any(np.min(t[1:], axis=1) < np.max(t[:-1], axis=1)):
        raise ValueError("expected consecutive scans on a common clock")
    t = t.ravel()
    return {k + "_ms": float(1000 * np.median(np.abs(t[b] - t[a]))) if a.size else None
            for k, (a, b) in pairs.groups.items()}


def _corr(x, y):
    if not x.size or np.ptp(x) == 0 or np.ptp(y) == 0:
        return None
    a = x - x.mean()
    b = y - y.mean()
    return float(np.clip(np.sum(a*b) / np.sqrt(np.sum(a*a) * np.sum(b*b)), -1., 1.))


def metrics(pairs, residual):
    """Pooled directed-pair statistics of e [m/s]. Missing denominators give None.

    corr uses clipped signed residuals. joint is P(both exceed) and conditional
    is P(target exceeds | source exceeds), with exceedance defined on |e|. The
    quantiles are computed on the original absolute residuals without clipping.
    """
    e = _checked(pairs, residual)
    tail = np.abs(e) > LIMIT
    q99, q999 = np.quantile(np.abs(e), [.99, .999])
    out = dict(tail_rate=float(tail.mean()), p99_abs=float(q99), p999_abs=float(q999),
               burst_p95=float(np.quantile(tail.mean(axis=1), .95)))
    clipped = np.clip(e.ravel(), -LIMIT, LIMIT)
    tail = tail.ravel()
    for key, (a, b) in pairs.groups.items():
        src = tail[a]
        count = np.count_nonzero(src)
        both = np.count_nonzero(src & tail[b])
        out[key + "_n"] = a.size
        out[key + "_corr"] = _corr(clipped[a], clipped[b])
        out[key + "_joint"] = both / a.size if a.size else None
        out[key + "_conditional"] = both / count if count else None
    return out
