"""Sweep the published signed-IQ receiver and test two-peak separability."""
from __future__ import annotations

import argparse
import csv
from dataclasses import asdict
import hashlib
import io
import itertools
import json
from pathlib import Path
import platform
import re
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from validation.chirps import C, Ramp, decode, synthesize  # noqa: E402

BANDWIDTH_GHZ = (1, 2, 4)
RATE_MHZ = (125, 250, 500)
RANGE_M = (5, 30, 120)
SPEED_MPS = (-15, 0, 15)
SNR_DB = (None, 10, -10, -20)
SEEDS = (17, 43, 113, 271, 997)
SEPARATION_BINS = (.5, 1., 1.5, 2., 2.5, 3., 4.)
PHASES = 16
PADDING = 4


def headroom(ramp, r, v):
    """Nyquist margin from source frequency and retarded emission time."""
    ratio = (C - v) / (C + v)  # derivative of transmit time wrt receive time
    carrier = C / ramp.wavelength_m
    t0 = (round(ramp.ramp_s*ramp.rate_hz) - ramp.samples) / ramp.rate_hz
    beats = []
    for i, sign in enumerate((1, -1)):
        for rx in (t0, ramp.ramp_s):
            reflection = (C*(rx+i*ramp.ramp_s) - r)/(C+v)
            tx = 2*reflection - rx - 2*i*ramp.ramp_s
            if not 0 <= tx < rx:
                raise ValueError("echo outside chosen ramp")
            def source(x):
                return carrier + sign*ramp.slope*(x - ramp.ramp_s/2)
            beats.append(source(rx) - ratio*source(tx))
    return .5*ramp.rate_hz - max(map(abs, beats))


def limit(ramp, r, sign):
    """Positive speed magnitude on the specified side of the static solution."""
    lo, hi = 0., 300.
    if sign not in (-1, 1) or headroom(ramp, r, lo) <= 0 or headroom(ramp, r, sign*hi) > 0:
        raise ValueError("invalid bracket for this range, slope or ADC rate")
    for _ in range(46):
        mid = (lo+hi)/2
        if headroom(ramp, r, sign*mid) > 0:
            lo = mid
        else:
            hi = mid
    return (lo+hi)/2


def recover(ramp, r, v, db=None, rng=None):
    margin = headroom(ramp, r, v)
    try:
        iq = synthesize(ramp, r, v, snr_db=db, rng=rng)
    except ValueError as exc:
        if str(exc) != "undersampled optical beat" or margin >= 0:
            raise
        return dict(status="out_of_band", margin_hz=margin, dr_m=None, dv_mps=None)
    if margin <= 0:
        raise RuntimeError("synthesizer accepted an out-of-band beat")
    # The decoder has no reference distance, speed, field phase or SNR.
    rr, vv, _, _ = decode(ramp, iq)
    return dict(status="decoded", margin_hz=margin, dr_m=rr-r, dv_mps=vv-v)


def grid():
    for b, fs, r, v in itertools.product(BANDWIDTH_GHZ, RATE_MHZ, RANGE_M, SPEED_MPS):
        ramp = Ramp(bandwidth_hz=b*1e9, rate_hz=fs*1e6)
        for db in SNR_DB:
            for seed in (SEEDS if db is not None else (None,)):
                # Paired standard normal draws across SNR settings at a fixed point.
                gen = np.random.default_rng([seed, b, fs, r, v+15]) if seed is not None else None
                yield dict(b_ghz=b, fs_mhz=fs, r_m=r, v_mps=v, snr_db=db, seed=seed,
                           **recover(ramp, r, v, db, gen))


def boundaries():
    for fs, r, sign in itertools.product(RATE_MHZ, RANGE_M, (-1, 1)):
        ramp = Ramp(rate_hz=fs*1e6)
        vmax = sign*limit(ramp, r, sign)
        for fraction in (.99, 1.01):
            result = recover(ramp, r, fraction*vmax)
            if (result["status"] == "decoded") != (fraction < 1):
                raise RuntimeError("unexpected boundary behaviour")
            yield dict(fs_mhz=fs, r_m=r, limit_mps=vmax, fraction=fraction, **result)


def peak_pair(power, truth_bins):
    """Score the two strongest local maxima without using truth to find peaks."""
    peaks = np.flatnonzero((power > np.roll(power, 1)) & (power > np.roll(power, -1)))
    if peaks.size < 2:
        return False
    a, b = np.sort(peaks[np.argsort(power[peaks])[-2:]])
    err = abs(np.array([a, b])/PADDING - np.sort(truth_bins))
    lower, upper = sorted((power[a], power[b]))
    valley = np.min(power[a:b+1])
    return bool(max(err) <= .5 and lower >= upper*10**(-6/10) and valley <= lower*10**(-3/10))


def pairs():
    """Equal field amplitudes from two static reflectors within one footprint."""
    for b in BANDWIDTH_GHZ:
        ramp = Ramp(bandwidth_hz=b*1e9)
        dr = C*ramp.rate_hz/(2*ramp.slope*ramp.samples)
        r = 30.
        first = synthesize(ramp, r, 0)
        for sep in SEPARATION_BINS:
            second = synthesize(ramp, r + sep*dr, 0)
            # The omitted optical constants enter the relative phase here.
            detected = []
            for j in range(PHASES):
                iq = first + np.exp(2j*np.pi*j/PHASES)*second
                z = np.fft.fft(iq*np.hanning(ramp.samples), n=PADDING*ramp.samples, axis=1)
                power = abs(np.fft.fftshift(z, axes=1))**2
                true_bins = r/dr + np.array([0., sep])
                detected.append(all(peak_pair(row, ramp.samples/2 + s*true_bins)
                                    for s, row in zip((1, -1), power, strict=True)))
            yield dict(b_ghz=b, bin_m=dr, separation_bins=sep, separation_m=sep*dr,
                       phases=PHASES, resolved=sum(detected),
                       phase_mask="".join(str(int(v)) for v in detected))


def edge(exe):
    """Native sub-ray grouping at a partially occluded 10 m / 25 m edge."""
    for angle in (0., .00005, .0001, .00025, .001):
        p = subprocess.run([str(exe.resolve()), "--divergence", str(angle)],
                           capture_output=True, text=True, check=True)
        meta = {k: int(v) for k, v in re.findall(r"(\w+)=(\d+)", p.stderr)}
        hits = list(csv.DictReader(io.StringIO(p.stdout)))
        if len(hits) != meta["returns"] or sum(int(h["contributors"]) for h in hits) != meta["subrays"]:
            raise RuntimeError("edge contributors do not cover all sub-rays")
        for h in hits:
            yield dict(half_angle_rad=angle, **meta, **h)


def summarize(rows):
    for db in SNR_DB:
        group = [x for x in rows if x["snr_db"] == db]
        valid = [x for x in group if x["status"] == "decoded"]
        errors = np.array([[x["dr_m"], x["dv_mps"]] for x in valid])
        rms = np.sqrt(np.mean(errors**2, axis=0))
        yield dict(snr_db=db, attempted=len(group), out_of_band=len(group)-len(valid),
                   decoded=len(valid), range_rmse_m=float(rms[0]), speed_rmse_mps=float(rms[1]))


def save(path, records):
    with path.open("x", encoding="utf8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(records[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--out", type=Path, required=True, help="new output directory")
    cli.add_argument("--native-optics", type=Path, help="path to optional fmcw_optics executable")
    args = cli.parse_args()
    out = args.out
    out.mkdir(parents=True)
    git = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True) \
        if (ROOT/".git").exists() else None
    manifest = dict(schema="fmcwsim-optical-grid-v1", status="running",
                    git=git.stdout.strip() if git and not git.returncode else None,
                    platform=platform.system(), machine=platform.machine(), cpu=platform.processor(),
                    python=platform.python_version(), numpy=np.__version__, default_ramp=asdict(Ramp()),
                    inputs={"receiver": digest(ROOT/"validation/chirps.py"), "grid": digest(Path(__file__))},
                    bandwidth_ghz=BANDWIDTH_GHZ, rate_mhz=RATE_MHZ, range_m=RANGE_M,
                    speed_mps=SPEED_MPS, snr_db=SNR_DB, seeds=SEEDS,
                    separation_bins=SEPARATION_BINS, phase_count=PHASES)
    try:
        results = list(grid())
        save(out/"trials.csv", results)
        save(out/"summary.csv", list(summarize(results)))
        save(out/"boundary.csv", list(boundaries()))
        save(out/"pairs.csv", list(pairs()))
        if args.native_optics:
            manifest["inputs"]["native_optics"] = digest(args.native_optics)
            save(out/"edge.csv", list(edge(args.native_optics)))
        manifest["outputs"] = {p.name: digest(p) for p in sorted(out.glob("*.csv"))}
        manifest["status"] = "pass"
    except Exception as exc:
        manifest.update(status="failed", failure=str(exc))
        raise
    finally:
        (out/"manifest.json").write_text(json.dumps(manifest, indent=2, allow_nan=False)+"\n",
                                          encoding="utf8", newline="\n")
    print((out/"summary.csv").read_text("utf8"), end="")


if __name__ == "__main__":
    main()
