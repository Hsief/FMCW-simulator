# FMCW-Sim native measurement contract · P0/P1 v1

**Use this for the native generator.** Check transform direction, point and IMU time, and Doppler sign before consuming generated files. The browser/bridge wire format is documented [separately](api-reference.md); do not infer its clock layout from this contract.

This document defines the public semantics of `cpp_core/`. The initial contract was checked against browser baseline `0ad94f58c4c1cb66a24b14cb090a234593647ce2`. A change to a frame, sign, clock, or storage layout requires a new contract version and updated verification cases.

## P0 repository audit

| Existing area | Observed responsibility | Boundary for the native library |
|---|---|---|
| `src/App.tsx`, `src/components/`, `src/core/physics.ts` | React, Three.js, Rapier dynamics and controls | No runtime link or frontend changes |
| `src/core/sensor.ts`, `scanEngine.ts` | LiDAR-origin ego pose, beam offsets, sign selector, optional motion slices and noise. The web IMU is derived from LiDAR pose and configured extrinsics. | Native input is a body/IMU trajectory. Evaluate it at every emission and apply the lever arm exactly once. |
| `src/core/meshBvh.ts`, `world.ts`, `public/assets/` | Browser mesh and world acceleration, authored and procedural scenes | Separate fp64 mesh/BLAS implementation. No scene or renderer dependency. |
| `src/core/researchValidation.ts`, `scripts/validate_research.ts` | Browser analytical plane fixture | Independent native GoogleTests, no imported browser answers |
| `src/core/bridgeClient.ts`, `dataset.ts`, `bridge/example_cpp_adapter.cpp` | Existing 40-byte web binary points and decoder | A separate in-memory P1 buffer. Existing archives and web wire format remain unchanged. |
| `bridge/`, `src/core/slam/`, `docs/datasets.md` | Python adapters, SLAM estimators, archival metadata | Measurements and exact labels stay separate. No SLAM scores or adapters in P1. |
| `package.json`, `bun.lock`, `.github/workflows/` | Web build, tests, GitHub Pages | Baseline contains no CMake target. Build the standalone static library using CMake from `cpp_core/`. |

## Frames and units

All scales use SI units (m, s, rad). Coordinates are right handed, with column
vectors. `T_AB` maps **from B into A**. World W is ENU (east, north, up).
Body B coincides with the IMU origin. Both B and LiDAR L are FLU (X forward,
Y left, Z up). An identity body pose faces east. A rotation is active, in SO(3).

- `T_BL = (R_BL, p_BL)`, `p_B = R_BL * p_L + p_BL`. The offset is the
  position of the optical origin in B.
- `R_WL = R_WB R_BL`, `p_WL = p_WB + R_WB p_BL`.
- `v_WL_W = v_WB_W + R_WB (omega_WB_B × p_BL)`.
- `ITrajectorySE3` provides `R_WB, p_WB, v_WB_W, a_WB_W, omega_WB_B` at
  time t. Velocity and acceleration are world derivatives of body position.
  `omega_WB_B = vee(R_WB^T R_dot_WB)`. The ideal IMU reads this body rate
  and `f_true_B = R_WB^T (a_WB_W - g_W)` with `g_W = (0,0,-9.80665)`.
  A motionless level IMU therefore measures +9.80665 on z.

## Clock and observation model

`t_k` is the frame start in seconds (double). Rays carry nonnegative
`dt_scan(i)` relative to the LiDAR frame start, a unit direction `u_i_L` and
ring index. `t_emit = t_k + dt_scan(i) + dt_sync`. A positive sync offset
evaluates the trajectory later. The IMU clock is the trajectory clock.
A synchronized batch covers the half-open physical scan interval
`[t_k + dt_sync, t_k + dt_sync + period)`. Use a common time origin across
batches, avoiding duplicate IMU samples at boundaries. Scan tables cover
`[0,period)` with deterministic ray order. The spline accepts its final
endpoint and rejects times outside its support. No implicit pose clamping.

The ideal coherent optical sensor represents FMCW LiDAR near 1550 nm. Its
observable is a single nearest surface return. It ignores light travel time,
occlusion changes during propagation, material response, waveforms and noise.

1. Evaluate both sensor and objects at the same `t_emit`. Rotate the beam
   `d_i_W = R_WL u_i_L` and intersect in `[min_range, max_range]`.
2. Keep the nearest hit at distance r. Report the instantaneous point
   `q_L = r u_i_L` without deskew and `q_hit_W = p_WL + r d_i_W`.
   A miss produces no record. Both output arrays keep identical hit order
   and ray IDs. Static surfaces have zero velocity.
3. Moving objects own local meshes. Apply the inverse pose to the ray,
   preserving metric distance. At the hit use
   `v_target_W = v_Om_W + omega_Om_W × (q_hit_W - p_Om)`.
   Here `omega_Om_W = R_WOm omega_Om_Om`. The dynamic flag records object
   membership, even at instantaneous zero speed.
4. Freeze `v_true = sign * (v_target_W - v_WL_W).dot(d_i_W)`.
   `sign` is exactly +1.0 (default, receding positive, corresponding to
   web `approaching_negative`) or -1.0 (approaching positive).
   Static returns obey `v_true = -sign * (R_WL^T v_WL_W).dot(u_i_L)`.

## Precision, reproducibility and scope

Use IEEE-754 double for all physics, angles, time, BVH bounds, intersections,
spline powers and derivatives, IMU and Doppler. Convert measurements to fp32
only when forming `Point4D`. `Point4DGT` keeps fp64 geometry, times and velocity
plus integer identifiers, including `object_id` and `is_dynamic`. Wire records
are plain scalars with explicit, initialized storage and layout assertions.
Readers must use the native header for offsets. No implicit reinterpretation
of a web archive is supported.

The P1 default is noiseless. A disabled-by-default deterministic test hook
exercises counter-based sampling using unsigned 64-bit
`(global_seed, stream_id, frame_id, ray_id)` keys. It can perturb the
measurement buffer only. Exact truth remains invariant. Parallelism must
preserve original ray order and produce byte-identical buffers for the same
build and platform. Cross-compiler and cross-libm bit identity is outside this
contract. No fast-math, P2 stochastic model, measured-data fitting, WASM,
frontend integration, or changes to the deployed site are part of P1.
