"""Single-return, signed optical IQ synthesis and FFT ranging on native v1 rays."""
import argparse
import csv
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path

import numpy as np

C = 299_792_458.0


@dataclass(frozen=True)
class Ramp:
    wavelength_m: float = 1550e-9
    bandwidth_hz: float = 2e9
    ramp_s: float = 50e-6
    rate_hz: float = 250e6
    blank: float = .1

    def __post_init__(self):
        if not all(math.isfinite(x) and x > 0 for x in
                   (self.wavelength_m, self.bandwidth_hz, self.ramp_s, self.rate_hz)):
            raise ValueError("positive finite wavelength, bandwidth, ramp duration and IQ rate required")
        n = self.rate_hz * self.ramp_s
        if not (0 <= self.blank < 1 and math.isfinite(n) and abs(n-round(n)) < 1e-7
                and self.samples >= 16):
            raise ValueError("use integral samples per ramp and retain at least 16 after blanking")
        if self.bandwidth_hz >= 2 * C / self.wavelength_m:
            raise ValueError("sweep reaches zero optical frequency")

    @property
    def samples(self):
        return round(self.rate_hz*self.ramp_s) - math.ceil(self.blank*self.rate_hz*self.ramp_s)

    @property
    def slope(self):
        return self.bandwidth_hz/self.ramp_s


def synthesize(ramp, distance, speed, *, migration=True, snr_db=None, rng=None):
    """Return (up,down) x time complex samples. Positive speed means recession.

    t=0 is the start of the up ramp. The moving model uses constant radial
    motion of the reflector relative to a fixed optical centre over the pair.
    """
    if not (0 < distance < math.inf and abs(speed) < C):
        raise ValueError("invalid range or radial speed")
    t = (round(ramp.ramp_s*ramp.rate_hz)-ramp.samples + np.arange(ramp.samples))/ramp.rate_hz
    # Phase is in cycles. Compute LO minus delayed phase before sampling,
    # without ever sampling the optical carrier at the baseband rate.
    delay0 = 2*distance/(C+speed if migration else C)
    drift = 2*speed/(C+speed) if migration else 0.
    fd = (C*drift if migration else 2*speed)/ramp.wavelength_m
    result = []
    for i, slope in enumerate((ramp.slope, -ramp.slope)):
        for x in (t[0], ramp.ramp_s):
            tau = delay0 + drift*(x+i*ramp.ramp_s)
            if not 0 < tau <= x:
                raise ValueError("invalid delay or echo from a different ramp")
            beat = fd + slope*(tau + drift*(x - .5*ramp.ramp_s - tau))
            if not abs(beat) < .5*ramp.rate_hz:
                raise ValueError("undersampled optical beat")
        absolute = t + i*ramp.ramp_s
        delay = delay0 + drift*absolute
        phase = fd*absolute + slope*delay*(t-.5*ramp.ramp_s-.5*delay)
        result.append(np.exp(2j*np.pi*phase))
    iq = np.asarray(result)
    if snr_db is not None:
        if rng is None or not math.isfinite(snr_db):
            raise ValueError("provide a generator and a finite per-sample SNR")
        sigma = 10.**(-snr_db/20)/math.sqrt(2)
        iq += sigma*(rng.normal(size=iq.shape)+1j*rng.normal(size=iq.shape))
    return iq


def decode(ramp, iq):
    """Infer range, radial velocity and both signed IFs using only the sampled IQ."""
    iq = np.asarray(iq)
    if (iq.shape != (2,ramp.samples) or not np.iscomplexobj(iq)
            or not np.isfinite(iq).all()):
        raise ValueError("expected two finite complex ramps after blanking")
    n = 4*ramp.samples
    spectrum = np.abs(np.fft.fft(iq*np.hanning(ramp.samples), n=n, axis=1))
    peak = spectrum.argmax(axis=1)
    local = spectrum[np.arange(2)[:,None], (peak[:,None]+np.arange(-1,2)) % n]
    if not (np.isfinite(local).all() and np.all(local > 0)):
        raise ValueError("no usable peak")
    left, middle, right = np.log(local).T
    curvature = left+right-2*middle
    if np.any(curvature >= 0):
        raise ValueError("invalid peak curvature")
    k = peak+.5*(left-right)/curvature
    up, down = ((k+.5*n) % n-.5*n)*(ramp.rate_hz/n)
    return C*(up-down)/(4*ramp.slope), ramp.wavelength_m*(up+down)/4, up, down


def sample(folder, count, seed):
    """Uniform reservoir sampling without replacement in original file order."""
    cfg = json.loads((folder/"config.json").read_text(encoding="utf8"))
    if (cfg["schema"] != "fmcwsim-native-v1" or cfg["level"] != 0
            or cfg["sign"] not in (-1,1) or count <= 0):
        raise ValueError("expected native v1 Level 0 and a positive sample count")
    rng = np.random.default_rng(seed)
    picked = []
    with (folder/"truth.csv").open(encoding="utf8", newline="") as f:
        for i, row in enumerate(csv.DictReader(f)):
            j = i if i < count else rng.integers(i+1)
            if j >= count:
                continue
            item = (i, float(row["range"]), cfg["sign"]*float(row["doppler"]),
                    int(row["is_dynamic"]))
            if i < count:
                picked.append(item)
            else:
                picked[j] = item
    if len(picked) < count:
        raise ValueError("requested more hits than the dataset contains")
    return cfg, sorted(picked)


def experiment(folder, ramp, count=512, seed=42, snr_db=-10.):
    cfg, targets = sample(folder, count, seed)
    summary = dict(schema="fmcwsim-iq-v1", scene=cfg["scene"], trajectory=cfg["trajectory"],
                   frames=cfg["frames"], rays_per_frame=cfg["rays_per_frame"],
                   frame_rate_hz=cfg["rate"], seed=seed, count=count,
                   moving_object_hits=sum(h[3] for h in targets),
                   ramp=asdict(ramp), samples_per_ramp=ramp.samples, fft_padding_factor=4,
                   nominal_spacing_m=C*ramp.rate_hz/(2*ramp.slope*ramp.samples),
                   nominal_spacing_mps=ramp.wavelength_m*ramp.rate_hz/(2*ramp.samples),
                   results={})
    for label, motion, noise in (("fixed_delay", False, None),
                                 ("moving_delay", True, None),
                                 ("moving_delay_awgn", True, snr_db)):
        rng = np.random.default_rng([seed,1])
        errors = []
        same_sign = 0
        for index, r, v, _ in targets:
            try:
                iq = synthesize(ramp,r,v,migration=motion,snr_db=noise,rng=rng)
                distance, speed, up, down = decode(ramp,iq)
            except ValueError as e:
                raise ValueError(f"truth.csv data row {index}, {label}: {e}") from e
            errors.append((distance-r,speed-v))
            same_sign += int(up*down > 0)
        result = dict(snr_db=noise, same_sign_peaks=same_sign)
        for dimension, e in zip(("range_m","speed_mps"), np.array(errors).T, strict=True):
            result[dimension] = dict(rmse=float(np.sqrt(np.mean(e**2))),
                                     p95_abs=float(np.quantile(abs(e),.95)),
                                     max_abs=float(np.max(abs(e))))
        summary["results"][label] = result
    return summary


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("dataset", type=Path)
    args.add_argument("--out", type=Path, help="new aggregate JSON, stdout if omitted")
    args.add_argument("--count", type=int, default=512)
    args.add_argument("--seed", type=int, default=42)
    args.add_argument("--snr-db", type=float, default=-10.)
    defaults = asdict(Ramp())
    for key, value in defaults.items():
        args.add_argument("--"+key.replace("_","-"),type=float,default=value)
    opts = args.parse_args()
    ramp = Ramp(**{key:getattr(opts,key) for key in defaults})
    summary = experiment(opts.dataset, ramp, opts.count, opts.seed, opts.snr_db)
    text = json.dumps(summary, indent=2, allow_nan=False)+"\n"
    if opts.out is None:
        print(text, end="")
    else:
        with opts.out.open("x", encoding="utf8", newline="\n") as f:
            f.write(text)


if __name__ == "__main__":
    main()
