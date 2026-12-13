"""Private angular-block Doppler injection on a validated static Level 0 sequence."""
import argparse
import hashlib
import itertools
import json
import os
from pathlib import Path
import shutil
import tempfile

import numpy as np

if __package__:
    from . import blind, blocks, oracle_motion, verify
else:
    import blind, blocks, oracle_motion, verify


def write_example_rays(path):
    """Small forward raster for a reproducible 10 Hz native run."""
    az = np.deg2rad(np.tile(np.linspace(-12.5, 17.5, 32), 8))
    el = np.deg2rad(np.repeat(np.arange(-7.5, .5), 32))
    k = np.arange(len(az))
    lines = np.column_stack((.1*k/len(k), np.cos(az)*np.cos(el), np.sin(az)*np.cos(el),
                             np.sin(el), k//32))
    with Path(path).open("x", encoding="ascii", newline="\n") as f:
        np.savetxt(f, lines, delimiter=",", fmt=["%.17g"]*4+["%d"],
                   header=verify.HEADERS["rays"], comments="")


def support(bank):
    """Bound the footprint even for a broad or pathological training capture."""
    count = blocks.AZ * blocks.EL
    el, az = np.divmod(np.arange(count), blocks.AZ)
    az = 5 * (az - blocks.AZ//2)
    el = 2 * (el - blocks.EL//2)
    mask = (az >= -20) & (az < 20) & (el >= -8) & (el < 6)
    for drive in bank:
        occupied = np.concatenate([scan.occupied for scan in drive])
        mask &= np.bincount(occupied, minlength=count) >= 150
    return mask


def _rewrite(src, dst, cfg, custom, bank, coverage, mode, seed):
    # Same donor selection and draws as blocks.draw on fully covered scans.
    # Even a scan with no eligible hits advances the donor clock once.
    rng = np.random.default_rng(seed)
    shuffle = np.random.default_rng([seed, 1])
    eligible = support(bank)
    geometry = hashlib.sha256()
    rays, frames = cfg["rays_per_frame"], cfg["frames"]
    n = supported = selected = fallback = changed = tail = empty = 0
    squared = 0.
    with src.open("rb") as source, dst.open("xb") as out:
        out.write(source.readline())
        groups = itertools.groupby(source, lambda line: int(line.split(b",", 1)[0]))
        group = next(groups, None)
        for f in range(frames):
            if f % blocks.BLOCK == 0:
                drive = bank[rng.integers(len(bank))]
                start = rng.integers(len(drive) - blocks.BLOCK + 1)
            donor = drive[start + f % blocks.BLOCK]
            u = oracle_motion.beams(cfg, np.array([f]), custom)[-1]
            ids = blocks.cells(u)
            mask = eligible[ids]
            if coverage == "strict" and not mask.all():
                raise ValueError("unsupported emission direction, use a supported scan or explicit local mode")
            supported += int(mask.sum())
            if group is None or group[0] != f:
                empty += 1
                continue
            lines = list(group[1])
            group = next(groups, None)
            n += len(lines)
            for line in lines:
                geometry.update(line.rsplit(b",", 1)[0] + b"\n")
            indices = np.array([int(b.split(b",", 2)[1]) for b in lines])
            where = np.flatnonzero(mask[indices])
            selected += len(where)
            if len(where):
                delta, count = donor.sample(ids[indices[where]], rng)
                fallback += count
                if mode == "spatial_shuffle":
                    shuffle.shuffle(delta)
                for i, value in zip(where, delta, strict=True):
                    prefix, raw = lines[i].rsplit(b",", 1)
                    old = float(raw)
                    new = float(np.float32(old + value))
                    if not np.isfinite(new):
                        raise ValueError("nonfinite Doppler after injection")
                    diff = new - old
                    changed += int(diff != 0)
                    tail += int(abs(diff) > .5)
                    squared += diff**2
                    lines[i] = prefix + b"," + repr(new).encode("ascii") + raw[len(raw.rstrip(b"\r\n")):]
            else:
                empty += 1
            out.writelines(lines)
        if group is not None or not selected or not changed:
            raise ValueError("no effective injection or unconsumed native scans")
    return dict(emissions=rays*frames, supported_emissions=supported,
                supported_cell_ids=np.flatnonzero(eligible).tolist(), hits=n, injected=selected,
                ideal_outside=n-selected, scans_without_injection=empty, changed=changed,
                fallback=fallback, fallback_rate=fallback/selected, geometry_sha256=geometry.hexdigest(),
                added_rms_mps=float(np.sqrt(squared/selected)), added_abs_gt_05=tail)


def _path(path):
    return Path(os.path.abspath(path)).resolve()


def inject(source, training, delivery, audit, seed, coverage="strict", mode="block"):
    """Validate the trusted native sequence, then publish exactly one blind input."""
    if type(seed) is not int or seed < 0 or coverage not in ("strict", "local") or mode not in (
            "block", "spatial_shuffle"):
        raise ValueError("invalid seed, coverage or mode")
    for output in (delivery, audit):
        if os.path.lexists(output):
            raise FileExistsError("audit and delivery must both be new")
    root, folder, dest, audit = map(_path, (source, training, delivery, audit))
    for path, protected in ((dest, root), (audit, root), (dest, folder), (audit, folder), (dest, audit)):
        if path == protected or protected in path.parents or path in protected.parents:
            raise ValueError("input, delivery and audit must be disjoint")
    cfg = verify.settings(root)
    if cfg["level"] != 0 or cfg["scene"] not in ("street", "tunnel"):
        raise ValueError("require a static street or tunnel at Level 0")
    if cfg["dt_sync"] != 0 or cfg["rate"] != 10:
        raise ValueError("require synchronized native 10 Hz scans")
    check = verify.verify(root)
    if check["actor_hits"] or check["observed"] != check["hits"]:
        raise ValueError("unexpected dynamic hits or prior dropout")
    bank = blocks.fit(folder)
    custom = (np.loadtxt(root/"rays.csv", delimiter=",", skiprows=1, ndmin=2)
              if cfg["pattern"] == "custom" else None)
    audit.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=audit.parent) as temp:
        clean, stage = Path(temp)/"clean", Path(temp)/"stage"
        manifest = blind.export(root, clean, "fmcw")
        stage.mkdir()
        shutil.copyfile(root/"config.json", stage/"config.json")
        shutil.copyfile(clean/"imu.csv", stage/"imu.csv")
        stats = _rewrite(clean/"obs.csv", stage/"obs.csv", cfg, custom, bank, coverage, mode, seed)
        if (manifest["points"] != stats["hits"] or any(
                verify.sha(root/name) != digest for name, digest in check["sha256"].items())):
            raise ValueError("native source changed")
        ready = Path(temp)/"ready"
        final = blind.export(stage, ready, "fmcw")
        geometry = hashlib.sha256()
        with (ready/"obs.csv").open("rb") as data:
            next(data)
            for line in data:
                geometry.update(line.rsplit(b",", 1)[0] + b"\n")
        if geometry.hexdigest() != stats["geometry_sha256"]:
            raise ValueError("changed point geometry, ID or relative time")
        if (final["points"] != manifest["points"] or any(
                final["sha256"][name] != manifest["sha256"][name] for name in ("imu.csv", "config.json"))):
            raise ValueError("unexpected change to observation count, IMU or calibration")
        report = dict(schema="fmcwsim-private-injection-v1", scope="mixed residual stress only",
                      training=blocks.TRAINING, seed=seed, coverage=coverage, mode=mode,
                      numpy=np.__version__, native=check, delivery=final,
                      code={p.name: verify.sha(p) for p in (Path(__file__), Path(blocks.__file__))},
                      **stats)
        blind.save(audit.parent, audit.name, report)
        # Only these four files belong in the algorithm's read-only mount.
        dest.mkdir(mode=0o700, parents=True)
        for name in [*final["sha256"], "manifest.json"]:
            with (ready/name).open("rb") as src, (dest/name).open("xb") as dst:
                shutil.copyfileobj(src, dst)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("source", "training", "delivery"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--audit", type=Path, required=True, help="new, private evaluator JSON file")
    parser.add_argument("--seed", type=int, required=True)
    parser.add_argument("--coverage", choices=["strict", "local"], default="strict")
    parser.add_argument("--mode", choices=["block", "spatial_shuffle"], default="block")
    try:
        result = inject(**vars(parser.parse_args()))
        print(json.dumps({k: result[k] for k in ("hits", "injected", "ideal_outside", "fallback")}))
    except (OSError, KeyError, ValueError, TypeError, OverflowError) as exc:
        parser.error(str(exc))
