# Level 1 native observations

**Before comparing runs:** save the model configuration, seed and declared units. Compare the ideal model and the statistical observation categories separately; their error parameters are not a calibration for a commercial instrument. See [the native contract](SPEC_CONTRACT.md).

The [Level 0 contract](SPEC_CONTRACT.md) still governs clocks, geometry,
coordinate frames, Doppler sign and the two native point layouts. The optional
post-detection stage in [measurement.hpp](../cpp_core/include/fmcwsim/measurement.hpp)
accepts an ideal frame and returns a separate observation buffer. All model
parameters below are synthetic. The implementation has no sensor-specific fit.

## Use a persistent model per sensor

```cpp
#include <fmcwsim/measurement.hpp>
#include <fmcwsim/simulator.hpp>

using namespace fmcwsim;

void run(const Scene& scene, const ITrajectorySE3& motion, const ScanTable& scan) {
    SimConfig physical;
    Simulator simulator(physical);
    MeasurementConfig noise;
    noise.seed = 2026;
    noise.range_sigma = 0.04;
    noise.doppler_sigma = 0.20;
    noise.correlation = -0.65;
    noise.dropout_probability = 0.2;
    noise.min_range = physical.min_range;
    noise.max_range = physical.max_range;
    noise.gyro_walk = 0.0001;
    MeasurementModel sensor(noise);
    for (std::uint64_t k = 0; k < 10; ++k) {
        const auto ideal = simulator.simulate(scene, motion, scan, k * scan.period(), k);
        const Observations data = sensor.observe(ideal, k);
        // Pass data.points and data.imu to the estimator.
        // In a separate evaluator, join on (k, ray_id) against ideal.truth.
    }
}
```

The input must contain the original fp64 `truth` and ideal `imu`. The model
ignores `Frame::points`, including any P1 test-hook perturbations. This avoids
double rounding. The P1 simulator, data types and legacy browser archives are
unchanged. A caller with multiple sensors should assign distinct seeds to
independent devices and keep a single IMU stream for a shared physical IMU.

## Range and Doppler

1. Begin with each nearest ideal surface hit. The geometric gate in
   `SimConfig` has already run. Discard a return with probability
   `dropout_probability`. A miss cannot produce a false return in this model.
2. Draw independent standard normals $z_1,z_2$. Set $s$ to
   `outlier_scale` with probability `outlier_probability` and 1 otherwise.
   With $\rho=\text{correlation}$, perturb range in m and signed radial speed
   in m/s as follows.

   $$
   r' = r+s\,\sigma_r z_1, \qquad
   v' = v+s\,\sigma_v\bigl(\rho z_1+\sqrt{1-\rho^2}\,z_2\bigr).
   $$

   A common scale produces a two-component Gaussian mixture. With outlier
   probability $p$ and multiplier $a$, each marginal variance grows by
   $1+p(a^2-1)$. A zero-sigma channel stays noiseless. Correlation is defined
   in the chosen reported Doppler sign. Inverting this sign while preserving
   the same physical error covariance requires negating the correlation too.
3. Round to `range_step` and `doppler_step`, with halfway cases rounded away
   from zero. Reject measured ranges outside the inclusive
   `[min_range, max_range]` gate. A positive distance rounded to zero is
   discarded. At an ideal zero range the beam direction cannot be recovered
   from the hit, so a nonzero perturbation also discards that hit.
4. For `velocity_limit` $L>0$, fold speed modulo $2L$ into
   $[-L,L)$. If fp32 rounding crosses either bound, use the adjacent
   representable value inside the interval. To keep a uniform lattice after
   folding, choose a full period divisible by the Doppler step.
5. Preserve the original beam direction, ring, relative firing time and ray ID.
   Reproject the measured range along the beam in fp64, then convert the
   observation fields to the existing 32-byte fp32 point format. Gating takes
   place before this conversion. Report coverage alongside residual statistics
   because range gating can bias the surviving sample.

Zero disables quantization, folding, dropout or the corresponding noise scale.
The default configuration retains the full representable range. To apply an
additional output gate, set its limits explicitly. A digital step models output
rounding. Its value alone gives no optical resolving power or chirp parameters.

## IMU and clocks

Accelerometer and gyroscope axes use the body frame. For each scalar channel
and consecutive true sampling times $t_i$, the observation is

$$
b_0=b_{\mathrm{initial}},\quad
b_i=b_{i-1}+\sigma_{\mathrm{walk}}\sqrt{t_i-t_{i-1}}\,z_i,\quad
y_i=y_i^{\mathrm{ideal}}+b_i+\sigma_{\mathrm{sample}}\,w_i .
$$

The initial biases are the three-component `accel_bias` (m/s²) and `gyro_bias`
(rad/s). Independent standard normals drive each axis and process. The
`accel_walk` and `gyro_walk` coefficients are in bias units per square-root
second. The `accel_sigma` and `gyro_sigma` values are per-sample standard
deviations. Convert any spectral densities using the bandwidth of the actual
sampling setup before setting them.

`imu_time_offset` adds seconds to the reported IMU clock. It leaves sample
values and LiDAR firing times untouched. In contrast, `SimConfig::dt_sync`
shifts the physical interval and trajectory evaluation before this stage.
Both can be set independently.

## Determinism and verification

LiDAR draws are keyed by seed, stream, frame ID and original ray ID. Alternate
dropout settings or earlier misses preserve the noise on shared rays. IMU
draws are keyed by seed, stream, cumulative sample index and axis. IMU state
carries across batches, including empty frames. Process strictly increasing
IMU timestamps on one thread per model. A failed call leaves its IMU state
unchanged. Use `reset()` and replay from the first sample for an exact restart.
Random access to a later IMU frame requires the preceding bias state. Bitwise
replay is scoped to a common build and platform.

Run `ctest --test-dir <build> -R Measurement -V`. The tests exercise the
default identity mapping, truth immutability, ray keys, outlier scaling,
gate and alias boundaries, a 100,000-return synthetic distribution, a
20,000-sample IMU walk, frame partitioning, retry and validation errors.
Compare sample moments to their configured values before adding quantization,
selective gating, folding or outliers.

This stage supplies an error model for sensitivity studies. It does not
estimate optical power, incidence response, coherent phase, speckle, beam
divergence, multipath, weather, chirp nonlinearity or material properties.
Validating the synthetic distribution establishes software behavior only.
Claims about a physical device require independent calibration and held-out
measurements.
