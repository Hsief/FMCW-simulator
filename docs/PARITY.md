# Native and web measurement comparison

**Do not compare unlike paths.** Run the included matched fixture, check frames, time and sign, then compare results inside the fixture's scope. A type match or a close scalar average does not establish point-for-point agreement in an arbitrary browser scene.

The native [fixture executable](../cpp_core/cli/parity.cpp) calls the P1
`Simulator`. The [TypeScript verifier](../scripts/parity.ts) runs the existing
web `simulateFmcwScan` with per-ray motion, compares each return and checks
the original `analyticScanCase(97)` independently. These tests run offline
without a browser or GPU. The browser still uses its own simulation engine.

## Reproduce

Install the [native build dependencies](../cpp_core/README.md) and the
repository's JavaScript dependencies, then run from the repository root.
For a single-configuration Linux build use the following commands.

```sh
cmake -S cpp_core -B build/parity -DCMAKE_BUILD_TYPE=Release
cmake --build build/parity --target fmcw_parity --parallel
node --import tsx scripts/parity.ts build/parity/fmcw_parity
```

On Windows with a Visual Studio generator, build with `--config Release`
and pass `build/parity/Release/fmcw_parity.exe`. A Ninja Release build uses
`build/parity/fmcw_parity.exe`. To keep the native measurements for review,
redirect the executable's stdout to a UTF-8 file using a shell with byte
redirection. Pass the resulting JSON file to the same verifier.

```sh
build/parity/fmcw_parity > native.json
node --import tsx scripts/parity.ts native.json > comparison.json
```

The raw `fmcw-parity-v1` JSON includes truth for testing only. Do not send
it to estimators. A mismatched point or an unexpected contract change exits
nonzero. The report has separate `lidarPassed` and `legacyImu.equivalent`
fields. It deliberately has no blanket equivalence flag.

## Shared physical conditions

The body starts level at (0, 0, 2) m, travels east at 4 m/s and yaws at
1.2 rad/s. The static wall spans [19.5, 20.5] × [−50, 50] × [0, 30] m.
Range limits are 0.1 and 100 m, the scan period is 0.1 s, sync offset is zero
and geometric and Doppler noise are disabled. The two engines construct the
fixtures independently. The web uses oriented boxes and quaternion motion.
The native code intersects closed triangle boxes through its BVH.

- **Plane.** Match the original web research fixture's 97 forward beams at
  times $t_i=0.1i/96$ s. Both results must also satisfy the analytical
  $r=(19.5-4t)/\cos(1.2t)$ and $v=-4\cos(1.2t)$. The last web ray is
  at the inclusive endpoint. P1 accepts only $0\leq dt<T$. The native
  fixture places that one ray at offset zero of the next frame and maps its
  local ID back to 96. The verifier checks the native relative time and both
  absolute times. No ray is removed or moved in physical time.
- **Moving box.** A (1.5, 3, 3) m box starts at (9, 0, 2) m and moves at
  (0.5, −0.4, 0.3) m/s with yaw rate 1.3 rad/s. Its nearest visible surface
  can occlude the wall. The optical center is (0.7, 0.25, 0.1) m in body
  coordinates with 0.07 rad relative yaw. P1 applies the mount to the body.
  The web receives the initial optical velocity (3.7, 0.84, 0) m/s, including
  the rotating lever, and its carrier pose. The schedule spans ±24° azimuth
  on four elevations at −3°, −1°, 1° and 3°. Every 17th ray, starting at
  index zero, points backward to force a miss. The web grazing cutoff is set
  to 89.5° to avoid stochastic rejection on the selected surfaces.
- **Reversed sign.** Repeat the moving-box fixture with approaching-positive
  Doppler. The two native velocity arrays must sum to zero pointwise, and
  each run must separately match its web counterpart.

Each schedule has unique firing times. These identify web rays after
compaction. Check their order, ring, missed IDs, instance and dynamic flag.
Compare instantaneous local coordinates, range, Doppler and world-hit
components. The web reference point is restored to world coordinates from
the frame-start compensated point. Absolute tolerances are $10^{-10}$ m,
$10^{-10}$ m/s and $10^{-12}$ s. The native fp32 output is also compared
directly against web numbers using $10^{-5}$ m, $10^{-6}$ m/s and
$5\times10^{-9}$ s. Wire time uses the documented endpoint mapping.

## Windows verification record

MSVC 19.44 Release and Node.js 24 on Windows x64 produced the following
absolute maxima. The two moving runs share the same geometry and differ
only in Doppler sign.

| Fixture | Emitted | Matched hits | Agreed misses | Dynamic hits | Range (m) | Doppler (m/s) |
|---|---:|---:|---:|---:|---:|---:|
| Plane | 97 | 97 | 0 | 0 | 7.11e−15 | 4.44e−16 |
| Moving | 257 | 241 | 16 | 97 | 7.11e−15 | 1.78e−15 |
| Reversed | 257 | 241 | 16 | 97 | 7.11e−15 | 1.78e−15 |

The largest fp64 component error was 1.07e−14 m and all firing times
agreed exactly. Native fp32 maxima against web values were 9.54e−7 m,
2.33e−7 m/s and 3.71e−9 s (rounded upward). Replaying the raw JSON
produced the same decoded report. Adding 0.001 m/s to moving ray 43 in
a separate copy caused the verifier to reject that ray with exit code 1.

## Known IMU difference

The verifier samples a level, yawing body at 200 Hz with a coincident IMU,
no acceleration and all noise disabled. The native batch spans [0,T) and
the legacy web physics batch spans (0,T]. Both generate 20 samples, with
19 shared times. Pairing by array index gives a 5 ms shift. Their stationary
vertical specific forces are 9.80665 and 9.81 m/s² respectively, a difference
of 0.00335 m/s². Both report the 1.2 rad/s yaw rate. The verifier asserts
each original convention and reports the mismatch without silently adjusting
either stream. Align by physical time and declare the gravity convention
before fusing data.

This check covers only the stated ideal LiDAR fixtures. It does not establish
parity for imported city meshes, signal intensity, stochastic errors, arbitrary
trajectories, simultaneous beams or all IMU configurations. It provides no
independent calibration against a physical sensor.
