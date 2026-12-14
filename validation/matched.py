"""Private all-return residual resampling conditional on a 10-scan speed trace.

These draws may contain moving surfaces and reference errors. The donor
bank and individual draws contain real measurements. Do not redistribute.
The generator uses reference speed as a conditioning variable. Only the
resulting noisy observations should be passed to a downstream estimator.
"""
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

if __package__:
    from . import blocks
else:
    import blocks


BLOCK = blocks.BLOCK
NEIGHBORS = 20
TRAINING = {
    "boreas-2024-12-04-14-28": blocks.TRAINING["boreas-2024-12-04-14-28"],
    "boreas-2024-12-04-14-38": "bff6d7f9ae33031d4aaf439b3229bed00c9f5eac2c6990c4669b5d201a6e7002",
    "boreas-2024-12-04-14-44": blocks.TRAINING["boreas-2024-12-04-14-44"],
    "boreas-2024-12-04-14-50": "f9166272fd5330e04671b6c8418cefb4a26d104199d660199dd3f66625745b0f",
}
# Bind the actual sampled raw columns to each manifest. Exclude derived
# quantities here so small differences in floating-point interpolation are OK.
SAMPLES = {
    "boreas-2024-12-04-14-28": "35451f8b94b37f34a17bd05aec498bb77abeb4376801c878317e66b01dcef602",
    "boreas-2024-12-04-14-38": "9432fde0f812e37e31762bae937bc6b766fd15bed93413f9016099b5ac49ba59",
    "boreas-2024-12-04-14-44": "fd96eb2fd4b8ca714ffac32d8e26993323ce1629bd0a3ab837d146989f0ac399",
    "boreas-2024-12-04-14-50": "4ea9b6fd426fb5ef01eae840bf5d258421fcdb8a3c2507b348d7189067364f30",
}


@dataclass(frozen=True, repr=False)
class _Bank:
    segments: tuple
    profiles: np.ndarray


def _bank(drives):
    segments, profiles = [], []
    for scans, speed in drives:
        if (len(scans) < BLOCK or speed.shape != (len(scans),)
                or not np.isfinite(speed).all() or np.any(speed < 0)):
            raise ValueError("invalid donor speed trace")
        for start in range(len(scans) - BLOCK + 1):
            segments.append(scans[start:start+BLOCK])
            profiles.append(speed[start:start+BLOCK])
    if len(segments) < NEIGHBORS:
        raise ValueError("too few complete donor segments")
    return _Bank(tuple(segments), np.stack(profiles))


def _read(folder, name, manifest):
    meta = json.loads((folder / (name + ".json")).read_text(encoding="utf8"))
    expected = dict(sequence=name, scan_manifest_sha256=manifest, frames=300,
                    sample_per_scan=1024, seed=20261213, start_fraction=.3, context_scans=5,
                    valid=300*1024)
    if any(meta.get(k) != v for k, v in expected.items()):
        raise ValueError(f"unexpected donor window: {name}")
    with np.load(folder / (name + ".npz"), allow_pickle=False) as source:
        digest = hashlib.sha256()
        raw = {}
        for k in ("frame", "point", "x", "y", "z", "measured"):
            raw[k] = source[k]
            digest.update(raw[k].astype("<f8").tobytes())
        if digest.hexdigest() != SAMPLES[name]:
            raise ValueError(f"unexpected donor sample: {name}")
        f = raw["frame"]
        first = meta["first"]
        if not np.array_equal(f, np.repeat(np.arange(first, first + 300), 1024)):
            raise ValueError("incomplete donor scans")
        for k in ("valid", "ref_valid"):
            mask = source[k]
            if mask.shape != f.shape or mask.dtype.kind != "b" or not mask.all():
                raise ValueError("invalid donor return or missing reference")
        xyz = np.column_stack([raw[k] for k in "xyz"]).astype(float)
        velocity = np.column_stack([source["v"+k] for k in "xyz"]).astype(float)
        u = xyz / np.linalg.norm(xyz, axis=1, keepdims=True)
        ideal = -np.sum(u * velocity, axis=1)
        speed = np.linalg.norm(velocity, axis=1)
        residual = raw["measured"] - ideal
        for key, derived in (("speed", speed), ("ideal", ideal), ("residual", residual)):
            saved = source[key]
            if (saved.shape != f.shape or derived.shape != f.shape
                    or not np.allclose(saved, derived, rtol=0, atol=1e-11)):
                raise ValueError("inconsistent donor velocity or sign")
        return blocks._drive(u, f, source["residual"]), np.median(speed.reshape(300, 1024), axis=1)


def fit(training, extended=False):
    """Use 14-28 and 14-44 only unless explicitly adding 14-38 and 14-50."""
    if not isinstance(extended, bool):
        raise ValueError("extended must be a boolean")
    windows = TRAINING if extended else blocks.TRAINING
    return _bank(_read(Path(training), k, v) for k, v in windows.items())


def draw(bank, u, frame, speed, conditional, seed):
    """Sample each block independently, with replacement, from its 20 nearest.

    Rank all in-window segments by squared Euclidean distance of 10 frame
    speed medians. Resolve ties by drive order, then earliest starting scan.
    Draw donor points uniformly with replacement only from the corresponding
    5 x 2 degree cell in the matched frame. Missing cells retain the supplied
    conditional-model draws. speed_gap is the RMSE of frame medians (m/s).
    """
    if seed is None or not isinstance(bank, _Bank):
        raise ValueError("a fitted bank and fixed seed are required")
    grid = blocks.cells(u)
    scans = blocks._scans(frame, len(grid))
    speed = np.asarray(speed, dtype=float)
    result = np.array(conditional, dtype=float, copy=True)
    if (len(scans) % BLOCK or speed.shape != grid.shape or result.shape != grid.shape
            or not np.isfinite(speed).all() or np.any(speed < 0) or not np.isfinite(result).all()):
        raise ValueError("expected full 10-scan blocks and finite aligned speed and fallback")
    profiles = np.array([np.median(speed[s]) for s in scans]).reshape(-1, BLOCK)
    rng = np.random.Generator(np.random.PCG64(seed))
    ranks = rng.integers(NEIGHBORS, size=len(profiles))
    squared_error = 0.
    missing = 0
    for i, profile in enumerate(profiles):
        distances = np.sum((bank.profiles - profile)**2, axis=1)
        selected = np.argsort(distances, kind="stable")[ranks[i]]
        squared_error += distances[selected]
        for j, donor in enumerate(bank.segments[selected]):
            s = scans[i * BLOCK + j]
            ids = grid[s]
            slot = np.searchsorted(donor.occupied, ids).clip(max=len(donor.occupied)-1)
            hit = donor.occupied[slot] == ids
            missing += len(ids) - np.count_nonzero(hit)
            pool = slot[hit]
            if pool.size:
                index = donor.first[pool] + rng.integers(donor.count[pool])
                result[s][hit] = donor.residual[index]
    return dict(residual=result, missing_rate=missing / len(grid),
                speed_gap=float(np.sqrt(squared_error / len(scans))))
