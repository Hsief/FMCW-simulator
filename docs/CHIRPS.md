# From a native ray to complex optical beat samples

**To reproduce:** start with a native ideal observation or the supplied example and record the sampling and chirp parameters. Check both signed peak locations and recovered range/velocity; these independent single-return samples do not represent full-sensor ADC acquisition. See [optical model scope](OPTICS.md).

[chirps.py](../validation/chirps.py) turns an ideal range and radial velocity into a pair of signed complex baseband records. A receiver recovers both quantities from the samples. This complements the finite-beam and power calculations in [the native optical model](OPTICS.md). Each hit in this experiment represents one isolated reflector observed along a fixed direction for a full chirp pair.

## Run a reproducible experiment

Use Python 3.11 or 3.12 with NumPy and a native Release build. Change the executable path for Windows. Use new output paths on each run.

~~~sh
build/fmcw_dataset --out pair-data --scene dynamic --trajectory slalom --frames 30 --rate 10 --level 0 --columns 180 --threads 1
python validation/chirps.py pair-data --count 512 --seed 42 --snr-db -10 --out pair-check.json
python -m unittest validation.test_chirps -v
~~~

Use `--wavelength-m`, `--bandwidth-hz`, `--ramp-s`, `--rate-hz` and `--blank` to set wavelength, sweep bandwidth, half-period, complex sample rate and leading blanking fraction. The default input uses 1550 nm, 2 GHz, 50 µs, 250 MHz and 0.1. The sample rate times the half-period must be integral. The command samples truth rows uniformly without replacement with one fixed reservoir across the three conditions. An invalid signal aborts the comparison and identifies the row.

Use the Python interface to pass only the IQ data and waveform settings to another receiver. The range and speed in the example are the native first-hit values at the start of the rising ramp. To convert native Doppler to recession-positive velocity, multiply the recorded value by the configuration's `sign`.

~~~python
from validation.chirps import Ramp, synthesize, decode

ramp = Ramp()
iq = synthesize(ramp, distance=9.65, speed=0.8)
distance, velocity, rising_hz, falling_hz = decode(ramp, iq)
~~~

## Optical phase model

Let $t$ denote receive time from the beginning of the pair and $x$ local ramp time. The optical frequency is $c/\lambda + s S(x-T/2)$ with $s=+1$ on the rising ramp and $s=-1$ on the falling ramp, $S=B/T$ and $c=299792458$ m/s. The emitter and receiver share an optical centre. The IQ sample is the local field multiplied by the conjugate of its delayed copy. For optical path delay $\tau(t)$, integrating the instantaneous frequency gives the phase in cycles,

$$
\phi(t)=\frac{c}{\lambda}\tau(t)+s S\tau(t)\left[x-\frac{T}{2}-\frac{\tau(t)}{2}\right].
$$

We omit a constant phase and sample $\exp(2\pi i\phi)$. Evaluating the phase difference at baseband avoids discretising a 193 THz field. Two delay models separate the effects of motion.

1. **Frozen range.** Keep $\tau=2R/c$ in the sweep term. The carrier term advances at $2v/\lambda$ cycles per second. The two tones are $f_\pm=\pm 2SR/c+2v/\lambda$, consistent with the native linear-ramp decoder.
2. **Moving range.** In the optical centre's inertial frame, a point reflector recedes at constant signed radial speed $v$ from initial distance $R$. Light reflects at $t-\tau/2$, so $c\tau/2=R+v(t-\tau/2)$ and $\tau=2(R+vt)/(c+v)$. This changes both the carrier phase and the sweep phase. The sampled beat frequency can vary across each ramp.

The delayed field must remain on the same ramp after blanking. The code checks positive delay and $|\dot\phi|<f_s/2$ at both ends of each usable interval. These checks cover its interior because the instantaneous frequency and delay are affine. Complex Gaussian noise is optional. At a specified input SNR of $a$ dB, independent in-phase and quadrature components have variance $10^{-a/10}/2$ for a unit-amplitude field.

The receiver applies a symmetric Hann window, zero-pads each ramp to four times its usable length, and refines the largest magnitude FFT bin with a three-point parabola in log magnitude. It retains negative frequencies, including peaks crossing bin zero. The receiver estimates

$$
\hat R=\frac{c}{4S}(\hat f_+-\hat f_-),\qquad
\hat v=\frac{\lambda}{4}(\hat f_++\hat f_-).
$$

Both signed frequencies can be positive or both negative. Their signs are essential under this IQ convention. [Xue et al.](https://doi.org/10.1038/s41377-025-01872-4) discuss triangular optical ranging using positive beat magnitudes, which leads to a different sum and difference convention.

## Results on a moving scene

A Windows Release build produced 86,400 rays and 83,098 first hits in 30 scans. Of 512 sampled hits, 17 were on moving objects. The signed peaks had the same sign in 382 pairs in each condition. Each ramp retained 11,250 complex samples. The nominal unpadded beat-bin spacings correspond to 0.08328 m and 0.01722 m/s. A single isolated peak can be located to a fraction of a bin. Resolving two reflectors is a separate experiment.

| Input to the same receiver | Range RMSE (m) | Radial speed RMSE (m/s) |
|---|---:|---:|
| Frozen range, no added noise | 0.00000831 | 0.00000171 |
| Moving range, no added noise | 0.00019588 | 0.00001860 |
| Moving range, −10 dB per complex sample | 0.00105268 | 0.00021391 |

The [aggregate output](reliability/chirps.json) compares the recovered values to native values at the **start** of the pair. The moving model includes range migration over the 100 µs observation. The last row applies a synthetic per-sample SNR before integration. These numbers measure this receiver on simulated IQ. The driver processes each selected ray independently. Simulating an actual scanner also requires a beam schedule compatible with the dwell time, optical power, detector calibration, and a model for speckle and competing returns. The [tests](../validation/test_chirps.py) check the sampled phase against independent evaluations of local and reflected fields, signed peak recovery, alias rejection, noise power and native sign handling.
