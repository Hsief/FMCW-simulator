# Native six-degree-of-freedom data generation

**Inputs and expected output.** Select a built-in path or supply ordered pose knots and explicitly record their coordinate and time conventions. Verify the output interval, reference poses and point times before providing the generated observations to an estimator. See [the experiment kit](RESEARCH_KIT.md).

The `fmcw_dataset` executable accepts measured or designed **body poses** on a nonuniform time grid. It evaluates the pose and its derivatives at each emission and IMU tick. Every command below expects a new output directory. Run from the repository root with a C++17 compiler, Eigen 3.4 and CMake.

```sh
cmake -S cpp_core -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --parallel 2
ctest --test-dir build --output-on-failure

build/fmcw_dataset --out data-slalom --scene street --trajectory slalom \
  --frames 150 --columns 180 --rate 10 --threads 2
build/fmcw_dataset --out data-import --scene street \
  --trajectory-csv cpp_core/cli/example_poses.csv --frames 12 --rate 10
python cpp_core/tests/check_pose_track.py build/fmcw_dataset --threads 2
```

The Python check requires NumPy and SciPy. Use `--threads 1` on a serial build. For Visual Studio multi-configuration generators use `--config Release`, `ctest -C Release` and `build/Release/fmcw_dataset.exe`. An existing local GoogleTest installation can be selected with `-DFMCWSIM_SYSTEM_GTEST=ON`.

## Motion choices

* The default `--trajectory straight` retains the 5 m/s world-x reference, fixed orientation and original CSV columns.
* `--trajectory slalom` prescribes position in metres as \((5t, 0.9(1-\cos t), 0.3(1-\cos(0.93t)))\). Body x follows the 3D tangent and roll is \(0.055\sin(0.83t)\) radians. This synthetic motion starts at the world origin with identity attitude and varies all six pose components. Use it as an estimation fixture. Ground contact and vehicle dynamics do not constrain it.
* `--trajectory-csv` replaces `--trajectory`. The supplied [example](../cpp_core/cli/example_poses.csv) uses nonuniform sampling, padding on both ends and changes of quaternion sign. Its pose columns describe \(T_{WB}\), mapping FLU body coordinates to the local ENU world. The IMU is at B. The optical centre is 1.65 m above B along body z, with \(R_{BL}=I\). Do not add the lever arm to the input pose.
* For web hill geometry, use `--site-mesh site.ply --trajectory-csv trajectory.csv` in place of `--scene` and `--trajectory`. Retain the exported site manifest and mesh with the dataset. A supplied mesh replaces all built-in scenery. Built-in streets and tunnels remain finite fixtures along x, so trajectories outside them can yield empty scans. The CLI imposes neither lane following nor collision constraints.

## CSV contract

The header must be exactly `t,x,y,z,qx,qy,qz,qw`. Use plain comma-delimited finite decimals without a byte order mark, comments, whitespace or quoting. LF and CRLF work. Position is in metres and time is in seconds relative to nominal scan zero. Use strictly increasing times and 2 to 1,000,000 rows. The maximum pose line length is 1,024 bytes excluding line endings. Input quaternion norms must be within \(10^{-5}\) of one. Adjacent rotations with absolute quaternion dot product below \(10^{-10}\) are ambiguous. Sample more densely to resolve any turn of a half revolution or more.

With \(T=N/f\) seconds, the pose file must cover \([\min(0,\delta),T+\max(0,\delta)]\) for \(N\) frames, scan rate \(f\) and `--sync` correction \(\delta\). Include samples before and after that range to reduce sensitivity to end conditions. Absolute UTC/Unix timestamps require an explicit rebase before import. `--imu-offset` changes reported IMU timestamps through the Level 1 measurement model.

## Interpolation and observables

Translation and quaternion components are independently fitted with natural cubic splines in time. The unit quaternion sequence is sign-unwrapped first. A conservative convex-hull test on the quaternion Bézier controls rejects intervals where safe normalization cannot be certified. For raw quaternion spline \(q\), attitude is obtained from \(q/\|q\|\) and the analytic body angular velocity is \(2\,\mathrm{Im}(q^*\dot q)/\|q\|^2\). This C² interpolant reproduces sampled poses. It differs from the existing cumulative group B-spline, whose inputs are control poses. Sampling, reference errors and cubic overshoot can strongly affect acceleration. The importer does no filtering or extrapolation.

For a beam emitted at \(t=k/f+\Delta t_i+\delta\), the world optical velocity is \(v_L^W=v_B^W+R_{WB}(\omega_B\times p_{BL})\). Positive Doppler corresponds to increasing range. The 200 Hz physical IMU grid uses half-open shifted acquisition windows and body specific force \(R_{WB}^\top(a_B^W-g^W)\) with \(g^W=(0,0,-9.80665)\) m/s².

* `poses.csv` contains body pose and world body-origin velocity at nominal scan times \(k/f\). `truth.csv` contains emission-time references. The original imported pose file is copied as `trajectory.csv`. Treat both trajectories as privileged references and keep them out of estimator inputs.
* `obs.csv` and `tof.csv` share geometry, timing and the retained return mask. Only the former carries Doppler. This pair supports an observation ablation. It does not model the full detection physics of two different instruments.
* `config.json` retains schema `fmcwsim-native-v1` and adds `trajectory` with value `straight`, `slalom` or `pose_csv`. `speed_mps` is null for variable speed. Existing translation-only estimators cannot demonstrate full pose recovery on these data.

## Independent checks

The [SciPy test](../cpp_core/tests/check_pose_track.py) computes a separate natural cubic solution and checks exported poses, velocities, IMU samples, emission times, world hit coordinates, static Doppler including the rotating lever arm, paired observation equality and byte-identical CSV replay. The test varies rate and clock shift together to exercise three acquisition contracts. It cannot isolate a causal effect of rate or clock offset.

| Rate (Hz) | Sync (ms) | Hits | IMU rows | Max Doppler discrepancy (m/s) | Max specific force component discrepancy (m/s²) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | −5 | 3,337 | 240 | 4.44e−15 | 4.02e−14 |
| 10 | 0 | 6,695 | 240 | 3.55e−15 | 4.02e−14 |
| 20 | 5 | 13,433 | 240 | 3.55e−15 | 4.02e−14 |

These are numerical cross-checks for the same chosen interpolation law. They provide no estimate of hardware accuracy. Local Windows x64 Release tests used MSVC 19.44, NumPy 1.26.4 and SciPy 1.13.1. One- and two-thread CSV outputs matched byte for byte on that build. The GoogleTest suite also compares analytic rates with centred differences and checks a rotating two-knot trajectory against a closed-form Doppler and IMU solution.
