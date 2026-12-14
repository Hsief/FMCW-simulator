# Stationary initialization fixture

**Use before running an inertial estimator.** Keep the stationary prefix and check the initial time interval and IMU count before replay. This fixture concerns initialization, not odometry accuracy after motion. See [FMCW-LIO inputs](FMCW_LIO_INPUT.md).

Use [imu_start.csv](../cpp_core/cli/imu_start.csv) to test IMU initialization followed by six-degree-of-freedom motion. Follow the [native trajectory contract](NATIVE_TRAJECTORY.md). From the repository root run

```sh
build/fmcw_dataset --trajectory-csv cpp_core/cli/imu_start.csv --scene street \
  --frames 200 --rate 10 --columns 180 --level 0 --threads 2 --out imu-start
```

Keep `trajectory.csv`, `poses.csv` and `truth.csv` away from the estimator. The body starts at identity. Use \([0,2.5)\) seconds for stationary initialization. There is an additional 0.1 s of rest before a four-second quintic speed ramp. World-x speed approaches \(55/15.4\) m/s.

The following formulas define the pose samples, with time in seconds, position in metres and angles in radians. Sampling spans −0.5 to 20.5 seconds at 50 ms intervals, refined to 10 ms between 2.4 and 2.8 seconds to reduce spline leakage into the stationary window.

\[
u=\mathrm{clip}((t-2.6)/4,0,1),\qquad x=\frac{55}{15.4}\left[4(2.5u^4-3u^5+u^6)+\max(0,t-6.6)\right].
\]

\[
y=0.9(1-\cos(0.21x)),\qquad z=0.33(1-\cos(0.25x)).
\]

The forward axis follows the tangent. With primes denoting spatial derivatives with respect to x, ZYX yaw is \(\arctan y'\), pitch is \(-\arctan(z'/\sqrt{1+(y')^2})\) and roll is \(0.043\sin(0.24x)\). This is a prescribed sensor path above a static street. It does not represent a wheel-contact solution.

A Windows x64 Release run yielded 551,830 paired hits, 4,000 IMU samples and 55.234 m of path between nominal pose times 0 and 19.9 s. Absolute peak roll, pitch and yaw were 2.46°, 4.71° and 10.70°. During the first 500 ideal IMU samples the largest componentwise deviations from stationary specific force and zero angular rate were \(9.71\times10^{-12}\) m/s² and \(8.15\times10^{-16}\) rad/s or less. These quantify interpolation and roundoff on this fixture only.
