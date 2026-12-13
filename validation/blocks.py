"""Private empirical Doppler stress test, using all valid training returns.

Resample one donor *sequence* per 10 scans, then donor returns in angular
cells. A large residual can be real motion, reference error or a sensor
artifact. This sampler does not identify the cause, track a moving object
or model range, misses, material or within-scan timing. Do not distribute
the bank or individual draws: both contain actual measured residuals.
"""
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np


TRAINING = {
    "boreas-2024-12-04-14-28": "0926fb0f9eae49c22734d4fc9639be47ae3e8279796fc9b56a9029f2d3fe0b98",
    "boreas-2024-12-04-14-44": "d8c310bda749a90427d5c35a62bf4c152ffc1a7354110d736965a7f10af03415",
}
BLOCK = 10
AZ = 72
EL = 90


def cells(u):
    """5° azimuth by 2° elevation. Number cells in increasing azimuth then elevation."""
    u = np.asarray(u, dtype=np.float64)
    if (u.ndim != 2 or u.shape[1] != 3 or not len(u) or not np.isfinite(u).all()
            or np.any(np.abs(np.linalg.norm(u, axis=1) - 1) > 1e-6)):
        raise ValueError("expected nonempty N by 3 unit directions")
    x, y, z = u.T
    # Round only at the scale of angular round-off before assigning boundary rays.
    a = np.floor(np.round(np.degrees(np.arctan2(y, x)) / 5, 12)).astype(int)
    e = np.floor(np.round(np.degrees(np.arctan2(z, np.hypot(x, y))) / 2, 12)).astype(int)
    return (e + EL // 2).clip(0, EL - 1) * AZ + (a + AZ // 2) % AZ


def _scans(frame, n):
    f = np.asarray(frame)
    if f.shape != (n,) or f.dtype.kind not in "iu" or np.any(f < 0):
        raise ValueError("expected one nonnegative integer scan index per direction")
    if np.any(f[1:] < f[:-1]) or np.any(np.diff(f) > 1):
        raise ValueError("scans must be sorted and contiguous")
    bounds = np.r_[0, np.flatnonzero(np.diff(f)) + 1, n]
    return [slice(i, j) for i, j in zip(bounds[:-1], bounds[1:], strict=True)]


@dataclass(frozen=True, repr=False)
class _Donor:
    occupied: np.ndarray
    first: np.ndarray
    count: np.ndarray
    residual: np.ndarray

    def sample(self, target, rng):
        ids, inverse, sizes = np.unique(target, return_inverse=True, return_counts=True)
        slot = np.searchsorted(self.occupied, ids).clip(max=len(self.occupied) - 1)
        missing = self.occupied[slot] != ids
        if np.any(missing):
            # Index-space distance, with periodic azimuth. argmin on sorted
            # occupied cells resolves exact ties to the lowest cell ID.
            need = ids[missing, None]
            da = np.abs(need % AZ - self.occupied % AZ)
            de = need // AZ - self.occupied // AZ
            slot[missing] = np.argmin(np.minimum(da, AZ - da)**2 + de**2, axis=1)
        pool = slot[inverse]
        i = self.first[pool] + rng.integers(self.count[pool])
        return self.residual[i], int(sizes[missing].sum())


def _drive(u, frame, residual):
    grid = cells(u)
    scans = _scans(frame, len(grid))
    residual = np.asarray(residual, dtype=np.float64)
    if (len(scans) < BLOCK or residual.shape != grid.shape or not np.isfinite(residual).all()):
        raise ValueError("expected at least ten complete donor scans with finite residuals")
    donors = []
    for s in scans:
        order = np.argsort(grid[s], kind="stable")
        ids, first, count = np.unique(grid[s][order], return_index=True, return_counts=True)
        donors.append(_Donor(ids, first, count, residual[s][order]))
    return tuple(donors)


def fit(training_folder):
    """Read only the two frozen realio windows. Keep the entire bank in memory."""
    folder = Path(training_folder)
    bank = []
    for name, manifest in TRAINING.items():
        meta = json.loads((folder / (name + ".json")).read_text(encoding="utf8"))
        expected = dict(sequence=name, scan_manifest_sha256=manifest, frames=300,
                        sample_per_scan=1024, seed=20261213, start_fraction=.3, context_scans=5,
                        valid=300*1024)
        if any(meta.get(k) != v for k, v in expected.items()):
            raise ValueError(f"unexpected donor window: {name}")
        first = meta["first"]
        with np.load(folder / (name + ".npz"), allow_pickle=False) as source:
            f = source["frame"]
            if not np.array_equal(f, np.repeat(np.arange(first, first + 300), 1024)):
                raise ValueError("incomplete donor scans")
            for k in ("valid", "ref_valid"):
                mask = source[k]
                if mask.shape != f.shape or mask.dtype.kind != "b" or not mask.all():
                    raise ValueError("invalid donor return or missing reference")
            xyz = np.column_stack([source[k] for k in "xyz"]).astype(float)
            v = np.column_stack([source["v"+k] for k in "xyz"]).astype(float)
            radius = np.linalg.norm(xyz, axis=1)
            if np.any(radius <= 0):
                raise ValueError("missing donor geometry")
            u = xyz / radius[:, None]
            ideal = -np.sum(u * v, axis=1)
            residual = source["measured"] - ideal
            for key, derived in (("ideal", ideal), ("residual", residual)):
                saved = source[key]
                if (saved.shape != f.shape or derived.shape != f.shape
                        or not np.allclose(saved, derived, rtol=0, atol=1e-11)):
                    raise ValueError("inconsistent donor velocity or sign")
            bank.append(_drive(u, f, source["residual"]))
    return tuple(bank)


def draw(bank, u, frame, seed):
    """Return aligned residual vectors and the fraction using a nearest-cell fallback.

    Only target directions and scan IDs are used. Each block independently
    chooses a drive, then a valid start in it, both uniformly with replacement.
    A partial final block uses a prefix. Spatial shuffling preserves each
    scan's exact empirical marginal. Global shuffling preserves the entire
    window's marginal. Neither shuffle regenerates the residuals.
    """
    if seed is None or not bank or any(len(drive) < BLOCK for drive in bank):
        raise ValueError("a fixed seed and complete donor windows are required")
    grid = cells(u)
    scans = _scans(frame, len(grid))
    rng = np.random.default_rng(seed)
    residual = np.empty(len(grid))
    fallback = 0
    for offset in range(0, len(scans), BLOCK):
        source = bank[rng.integers(len(bank))]
        start = rng.integers(len(source) - BLOCK + 1)
        for j, s in enumerate(scans[offset:offset+BLOCK]):
            residual[s], n = source[start+j].sample(grid[s], rng)
            fallback += n
    spatial = residual.copy()
    for s in scans:
        rng.shuffle(spatial[s])
    return dict(block=residual, spatial_shuffle=spatial, global_shuffle=rng.permutation(residual),
                fallback_rate=fallback / len(grid))
