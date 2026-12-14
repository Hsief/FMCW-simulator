# IMU clocks and the cross-runtime check

**Compare on time, not by row number.** Record each runtime, rate, frame boundary and sensor origin. Check time coverage before comparing specific force and angular velocity. The [measurement contract](SPEC_CONTRACT.md) defines the native clocks.

For new research sequences, select the TypeScript `simulateCanonicalImu` API exported from `src/core/sensor.ts`. It models an ideal sensor at the body origin and accepts an optional error on the reported timestamp. The web driving UI and existing archives retain their original convention. Record the API used with each experiment.

| Quantity | Canonical research API and native core | Legacy web ImuSimulator |
| --- | --- | --- |
| Batch, zero sync | [t, t + T) | (t, t + T] |
| Clock | epoch + k / imuHz, shared between scans | rounded count, rescaled within each window |
| Level stationary specific force | +9.80665 m/s² on z | +9.81 m/s² on z before errors |
| First sample at 200 Hz, t = 0 and T = 0.1 s | 0 ms | 5 ms |

Preserve existing timestamps when analyzing old recordings. Compare by physical time and account for the recorded gravity constant. Array indices are not interchangeable. The original `scripts/parity.ts` still tests the historical 5 ms and 0.00335 m/s² differences.

## Calling the research API

```ts
import { canonicalImuCalibration, imuBodyFromTrajectory, simulateCanonicalImu } from './src/core/sensor';
import { createDefaultEgoConfig, EgoTrajectoryController } from './src/core/scenes';

const config = createDefaultEgoConfig('alpine_pass');
config.mode = 'pure_rotation';
config.targetSpeed = 15;  // Controller's pure-rotation mode gives 1.2 rad/s here.
const trajectory = new EgoTrajectoryController([{x:0,y:0,z:0},{x:5,y:0,z:0}],false);
const window = {frameStartSec:0, periodSec:0.1, rateHz:200, epochSec:0, syncSec:0, stampOffsetSec:0};
const samples = simulateCanonicalImu(window, imuBodyFromTrajectory(trajectory,config,0));
const calibration = canonicalImuCalibration(config.mount,window.periodSec,'approaching_negative');
```

For custom trajectories, provide a function of time returning a unit body-to-world quaternion `qWB`, the second derivative of the **IMU origin** in ENU axes `accelerationWorld`, and FLU body rate `angularVelocityBody` in rad/s. The accelerometer returns R_WBᵀ(a_W − g_W), with g_W = (0, 0, −9.80665) m/s². The IMU stays at B for any LiDAR extrinsic. Only observations and nominal calibration belong in the algorithm input. Store injected mount and clock errors in the experiment manifest for scoring.

The window starts at `frameStartSec + syncSec`. The sample grid keeps a fixed epoch even if the scan duration spans a noninteger number of IMU ticks. `stampOffsetSec` changes the reported timestamp after the physical sample is evaluated. Use relative simulation seconds, keeping any Unix origin in separate integer metadata. The API rejects unsafe nanosecond labels and batches larger than one million ticks. Empty windows can return no samples.

The trajectory adapter handles the kinematic controller's convention for carrier acceleration expressed in LiDAR axes. A stationary or rotating IMU at the body origin does not gain centripetal acceleration from a displaced scanner. Manual Rapier snapshots instead contain optical accelerations, potentially including a peak over the scan. Supply independent continuous body kinematics for that case. The adapter inherits the controller's finite differences and the simplified derivatives of piecewise imported trajectories.

## Reproduce with the C++17 fixture

After installing project dependencies, build and run from the repository root.

```sh
cmake -S cpp_core -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build --target fmcw_imu_parity --config Release
node --import tsx --test src/core/imuParity.test.ts
node --import tsx scripts/imu_parity.ts build/fmcw_imu_parity
```

Multi-configuration Windows generators usually place the binary under `build/Release/fmcw_imu_parity.exe`. The fixture runs `Simulator::simulate` and `MeasurementModel::observe` with a nonzero optical offset and mount rotation. TypeScript independently evaluates six sinusoidal degrees of freedom, using explicit ZYX body-rate equations. Each two-second run checks frame membership, sample count, increasing timestamps, rounded nanoseconds and both vector norms. The per-sample tolerances are 10⁻¹² s, 10⁻¹² m/s² and 10⁻¹² rad/s.

| Scan Hz | IMU Hz | Epoch ms | Sync ms | Reported clock error ms | Samples |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 5 | 200 | 0 | 0 | 0 | 400 |
| 10 | 200 | 0 | 0 | 0 | 400 |
| 20 | 200 | 0 | 0 | 0 | 400 |
| 7 | 137 | −1 | −12 | +5 | 274 |
| 37 | 211 | +0.7 | +4 | −2 | 422 |

Windows x64 MSVC Release and Node 24 passed all 1,896 comparisons. The maximum timestamp discrepancy was 0 s. The maximum specific-force and gyro error norms were 1.123 × 10⁻¹⁴ m/s² and 4.441 × 10⁻¹⁶ rad/s, rounded upward. This measures agreement for a common analytic trajectory. It does not validate sensor noise against hardware or establish identical body kinematics for the interactive physics engine and native trajectories.
