# P1 verification · 2026-12-11

**Historical test record.** Read the date and build configuration before using a number from this page. For the commands appropriate to a new checkout use [Build and test](INTEGRATION.md#build-and-test).

This report records the native P1 run against baseline `0ad94f5`. Use the [measurement contract](SPEC_CONTRACT.md) for the conventions and the [native build guide](../cpp_core/README.md) for commands. The results below apply to the listed historical test system.

Linux x86-64, Intel Xeon Platinum 8573C, 9 OpenMP threads available, GCC 14.2.0,
CMake 3.31.10, Eigen 3.4.0, GoogleTest 1.15.2 from its pinned local source archive
via FetchContent. Release build, `-O3 -DNDEBUG`, no fast-math. All seven mandatory
tests run with their original bounds. Eight more cover trajectory derivatives,
small rotations, endpoints, IMU sampling, BVH, counters, scan tables and exceptions.

## Full CTest output

```text
Test project /workspace/scratch/64eb0275a26f/build
      Start  1: P1.StaticPlaneAndSphereRange
 1/15 Test  #1: P1.StaticPlaneAndSphereRange ...................   Passed    0.00 sec
      Start  2: P1.PureTranslationStaticDoppler
 2/15 Test  #2: P1.PureTranslationStaticDoppler ................   Passed    0.00 sec
      Start  3: P1.PureRotationLeverArmDoppler
 3/15 Test  #3: P1.PureRotationLeverArmDoppler .................   Passed    0.00 sec
      Start  4: P1.DynamicRotatingRigidTarget
 4/15 Test  #4: P1.DynamicRotatingRigidTarget ..................   Passed    0.00 sec
      Start  5: P1.ContinuousTimeRollingShutterConsistency
 5/15 Test  #5: P1.ContinuousTimeRollingShutterConsistency .....   Passed    0.00 sec
      Start  6: P1.AnalyticalIMURK4Convergence
 6/15 Test  #6: P1.AnalyticalIMURK4Convergence .................   Passed    0.00 sec
      Start  7: P1.SamePlatformThreadDeterminism
 7/15 Test  #7: P1.SamePlatformThreadDeterminism ...............   Passed    0.01 sec
      Start  8: Trajectory.CubicSplineCentralDifferences
 8/15 Test  #8: Trajectory.CubicSplineCentralDifferences .......   Passed    0.00 sec
      Start  9: Trajectory.CubicSplineScrewAndSmallAngles
 9/15 Test  #9: Trajectory.CubicSplineScrewAndSmallAngles ......   Passed    0.00 sec
      Start 10: Trajectory.CubicSplineKnotsAndSupport
10/15 Test #10: Trajectory.CubicSplineKnotsAndSupport ..........   Passed    0.00 sec
      Start 11: Trajectory.SinusoidalBodyRateAndAcceleration
11/15 Test #11: Trajectory.SinusoidalBodyRateAndAcceleration ...   Passed    0.00 sec
      Start 12: Contract.ImuGridAndSplineLowerBound
12/15 Test #12: Contract.ImuGridAndSplineLowerBound ............   Passed    0.00 sec
      Start 13: Contract.BVHBoundaryVisibilityAndClipping
13/15 Test #13: Contract.BVHBoundaryVisibilityAndClipping ......   Passed    0.00 sec
      Start 14: Contract.CounterAndScanTables
14/15 Test #14: Contract.CounterAndScanTables ..................   Passed    0.00 sec
      Start 15: Contract.OutOfSupportRayPropagatesException
15/15 Test #15: Contract.OutOfSupportRayPropagatesException ....   Passed    0.00 sec

100% tests passed, 0 tests failed out of 15

Total Test time (real) =   0.07 sec
```

## Mandatory tests and measured errors

```text
[----------] 7 tests from P1
[ RUN      ] P1.StaticPlaneAndSphereRange
range_max_fp64_m=2.344791028008e-13
range_max_fp32_m=1.808857874153e-06
[       OK ] P1.StaticPlaneAndSphereRange (0 ms)
[ RUN      ] P1.PureTranslationStaticDoppler
translation_max_mps=2.664535259100e-15
[       OK ] P1.PureTranslationStaticDoppler (0 ms)
[ RUN      ] P1.PureRotationLeverArmDoppler
lever_arm_max_mps=6.661338147751e-16
[       OK ] P1.PureRotationLeverArmDoppler (0 ms)
[ RUN      ] P1.DynamicRotatingRigidTarget
box_range_max_m=7.105427357601e-15
box_velocity_max_mps=3.782912880146e-15
box_doppler_max_mps=1.776356839400e-15
[       OK ] P1.DynamicRotatingRigidTarget (7 ms)
[ RUN      ] P1.ContinuousTimeRollingShutterConsistency
rolling_corrected_max_m=1.065814103640e-14
rolling_frame_start_max_m=8.038979155192e-01
[       OK ] P1.ContinuousTimeRollingShutterConsistency (0 ms)
[ RUN      ] P1.AnalyticalIMURK4Convergence
RK4 h=1.000000000000e-02 position_m=2.055951989908e-07 velocity_mps=6.001010477797e-08 rotation_frobenius=2.663201593659e-09
RK4 h=5.000000000000e-03 position_m=1.271346620649e-08 velocity_mps=3.681340155820e-09 rotation_frobenius=1.661541207719e-10
observed_order=4.015377249198e+00
RK4 h=2.500000000000e-03 position_m=7.903945052880e-10 velocity_mps=2.279283802088e-10 rotation_frobenius=1.038005263188e-11
observed_order=4.007640693381e+00
[       OK ] P1.AnalyticalIMURK4Convergence (3 ms)
[ RUN      ] P1.SamePlatformThreadDeterminism
team=1/8 hits=3603 point_bytes=115296 truth_bytes=432360
[       OK ] P1.SamePlatformThreadDeterminism (28 ms)
[----------] 7 tests from P1 (42 ms total)

```

The RK4 orders use log2 of successive position-error ratios over 5 seconds.
The finite-difference test independently checked all 16 matrix entries of
both SE(3) derivatives at 18 interior points, each at three step sizes.
At h = 0.00025 s, maximum Frobenius differences from the analytic first and
second derivatives were 2.1581011536e-07 and 3.4954485683e-07 respectively.
The deterministic test checks actual participation of eight worker threads,
byte equality of both arrays against serial, and invariance of truth when the
measurement hook is switched off.

## CPU benchmark

Each run repeats one 64,000-ray scan, 64 rings by 1,000 columns, with a moving
body, a static enclosure, columns, and a translating, rotating box. Two warmups
precede 11 timed trials. The reported median is specific to this shared host.

```text
threads=1 rays=64000 hits=64000 dynamic_hits=2607 triangles=1464 imu=20 warmup=2 repeats=11 median_ms=40.878206 throughput=1.565626 MRays/s checksum=1241018.946307
threads=9 rays=64000 hits=64000 dynamic_hits=2607 triangles=1464 imu=20 warmup=2 repeats=11 median_ms=9.103519 throughput=7.030248 MRays/s checksum=1241018.946307
```
