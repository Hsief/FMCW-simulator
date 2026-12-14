# Experimental optical FMCW forward model

**Experiment boundary.** First verify single-return range/velocity sign and the declared sampling interval. The footprint and receiver examples test specific approximations. Use the [base native measurement contract](SPEC_CONTRACT.md) for point-cloud generation.

This optional native experiment connects ideal P1 ray hits to signed optical beat frequencies and a simplified power envelope. It is an initial Level 2 component. It has analytical and synthetic checks only. No laser, material, detector or atmospheric coefficients have been fitted to real data. Existing P1 truth arrays, browser archives and Level 1 measurements are unchanged.

## Reproduce the edge experiment

After a native build, run these commands from the executable directory. Each invocation sends CSV to standard output and diagnostic counts to standard error.

```sh
./fmcw_optics
./fmcw_optics --divergence 0
./fmcw_optics --extinction 0.015 --curvature-up 0.04 --speckle
./fmcw_optics --threshold 5e-10
```

On Windows use `./fmcw_optics.exe`. Divergence is a half-angle in radians, extinction is in inverse metres, curvature is dimensionless, and the threshold is received optical power in watts. The example uses a 1550 nm carrier, a 2 GHz sweep over each 50 µs ramp, complex sampling at 250 MHz and 10% blanking. The sensor moves at 3 m/s toward two opaque panels. Their faces are perpendicular to the central ray. The near one begins 1 mm to the side of the ray at 10 m. The central ray passes it and intersects the far panel at 25 m.

| Synthetic check | Accepted returns | Interpretation |
| --- | --- | --- |
| Default 1 mrad half-angle | 10.000003 and 25.000006 m | 14 and 19 sub-rays contribute. Their oblique ranges exceed axial distance slightly |
| Zero divergence | 25 m | Only the central ray is traced |
| Up-ramp curvature 0.04 | 10.019736 and 25.048338 m | The linear decoder retains a positive range bias |
| Threshold 0.5 nW, default optics | 10.000003 m | Only the stronger near reflection clears the threshold |

The slight differences from nominal depth in the first row describe a particular quadrature and mixture rule. They do not establish the accuracy of a physical instrument.

## Signal and sign

The simulation freezes range and radial speed over a triangular chirp pair. Each geometric sub-ray gets its own P1 hit at the specified emission time. Define $v=s d$ for recorded Doppler $d$ and the actual P1 sign $s$ equal to +1 or −1. Positive $v$ means recession. Laser wavelength is $\lambda$, the vacuum speed of light is $c=299792458$ m/s, round-trip delay is $\tau=2R/c$, and the magnitude of the linear slope is $S=B/T$. For complex mixing of the local oscillator with the conjugated return, the signed IFs and the linear decoder are

$$
f_+=S\tau+2v/\lambda,\qquad f_-=-S\tau+2v/\lambda,
$$

$$
\widehat R=\frac{c(f_+-f_-)}{4S},\qquad
\widehat d=\frac{s\lambda(f_++f_-)}{4}.
$$

Both tones may have the same sign. Folding either to a magnitude would lose information. The sign convention therefore differs from presentations using positive beat magnitudes [1]. The optical carrier sets the Doppler scale. No radio-frequency scattering model is used.

For normalized time $x=t/T$, the forward model permits an optical frequency offset $\pm B[x+e_\pm(x^2-x)]$ relative to each ramp's starting frequency. This keeps the endpoints fixed. With $q=\tau/T$ the signed difference of the local and delayed optical frequencies is

$$
f_\pm(x)=\pm Bq[1+e_\pm(2x-1-q)]+2v/\lambda.
$$

The usable window is $[b,1]$ for blanked fraction $b$. A return with $q>b$ is rejected to avoid mixing across a turnaround. Each IF varies affinely over that window. We reject a return if either endpoint reaches the complex Nyquist limit. The midpoint gives the exact mean frequency of this affine function. The decoder still assumes linear ramps, making distortion measurable. The code does not compute phase-noise spectra, FFT peaks or linewidth broadening [2].

## Finite footprint and partial occlusion

`OpticalModel::footprint` builds one P1 scan table for one beam. It preserves ring and emission offset. The intensity profile in the paraxial angular plane is proportional to $\exp(-2r^2)$ where $r$ is the angular distance divided by the 1/e² half-angle. Integrated disk power through radius $r$ is $(1-\exp(-2r^2))/(1-\exp(-8))$ for $0\le r\le2$. Differences of disk powers weight the sampled annuli, and a central sample covers the innermost disk. The outer tail of about 0.034% is truncated before normalization. The default uses four rings of eight directions plus the central ray. Increasing quadrature density changes edge coverage. Evaluate convergence for the geometry of interest.

Pass `footprint.table` to `Simulator::simulate`, then pass the returned frame and footprint to `OpticalModel::detect` with the same `SimConfig::sign`. Each opaque sub-ray keeps its nearest intersection. Misses retain their original share of lost energy. A callback supplies reflectance and the front-facing incidence cosine at the wavelength of interest. For the example, both planes have outward normal −X. For arbitrary scenes supply surface normals in the same frame as the beam. P1 does not export triangle normals. The callback cannot infer optical reflectance from a rendering texture.

For a diffuse extended surface in the far field, the received-power approximation for sub-ray weight $w$ is [3]

$$
P_r=P_t w\eta\rho\cos\theta\left(\frac{D}{2R}\right)^2\exp(-2\alpha R).
$$

Here $D$ is the receiving aperture diameter, $\eta$ the aggregate optical efficiency, $\rho$ the reflectance and $\alpha$ a uniform one-way extinction coefficient. The CLI uses 10 mW transmitted power, 20 mm aperture diameter, 0.5 efficiency and near/far reflectances 0.35/0.65. These are illustrative inputs. Extinction models attenuation only. It does not simulate weather particles, volume backscatter, or refractive-index variation. Specular surfaces, transparent objects, diffraction and multipath are outside the scope.

## Detection and uncertainty

The mixture rule processes hits in increasing P1 ray index. A hit joins the first group for which both signed IF spans remain below one nominal Fourier bin $1/[T(1-b)]$. For static targets and linear ramps the corresponding range spacing is $c/[2B(1-b)]$, about 8.33 cm here. Each group uses a power-weighted frequency centroid. A near/far edge can produce two separate outputs or one blended output. This rule assumes correct up/down association. It sums powers and does not model coherent interference of complex fields or assign false pairs. Deterministic grouping can depend on the quadrature order.

Optional fully developed speckle multiplies each group power by $-\log U$ for an open-interval uniform draw [4]. A counter stream indexed by seed, frame, beam and group produces repeatable unit-mean exponential draws. Independent draws lack spatial and temporal correlations. A power threshold gates the result without a detector SNR claim. The procedure has no raw IQ synthesis, shot-noise model or real receiver calibration. Contributors and power are simulation diagnostics. Pass only the intended measurement fields across an algorithm boundary.

The six `Optics.*` tests cover analytical inversion for both velocity signs, aliasing and turnaround rejection, curvature bias, actual P1 geometry at resolved and unresolved edges, diffuse power and gating, and speckle repeatability plus first and second moments over 50,000 synthetic frames.

## References

1. Xue et al., [Pockels laser directly driving ultrafast optical metrology](https://doi.org/10.1038/s41377-025-01872-4), 2025. Triangular optical mixing and Doppler.
2. [Requirements for next-generation integrated photonic FMCW LiDAR sources](https://doi.org/10.1038/s41467-025-62027-y), 2025. Source nonlinearity and spectral effects.
3. [Correction of Incidence Angle and Distance Effects on TLS Intensity Data Based on Reference Targets](https://doi.org/10.3390/rs8030251), 2016. Extended diffuse target approximation, equation 2.
4. Goodman, [Some fundamental properties of speckle](https://doi.org/10.1364/JOSA.66.001145), 1976. Fully developed speckle statistics.
