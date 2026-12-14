# Interactive carriers and timing

**Use this for** controlling carrier motion without confusing target speed with attained motion. Choose the drive or prescribed path described below, record the carrier and sensor settings, and compare synchronized pose and scan times rather than displayed speed alone. Start from [scene and trajectory selection](world-editor.md).

The web app has two motion sources. Prescribed trajectories remain useful for repeatable scans with controlled perturbations. Driving uses a fixed-step Rapier world, normally 120 Hz, and the controllers described here. The C++ ideal experiment does not execute these controllers. Neither path has been calibrated against a real vehicle.

## Running a controlled comparison

In Play mode choose a carrier and a site. Use W/S to advance or brake and reverse, A/D to turn and Space to hold or brake. For the hexacopter, E/Q commands vertical velocity. Start a new run when changing the scan rate. The controller parameters are available through the TypeScript API. Preserve the settings with any research run that changes the defaults.

```ts
import { createZeroDrivingInput, initRapierPhysics, PhysicsWorldManager } from './src/core/physics';
import { scanSubsteps } from './src/core/carrierDynamics';

await initRapierPhysics();
const world = new PhysicsWorldManager({
  carrierType: 'vehicle',
  dynamics: { tireMu: .35, wheelbaseM: 2.9 },
});
try {
  const dt = 1 / 17;
  for (let k = 0; k <= 170; k++) {
    const command = { ...createZeroDrivingInput(), throttle: k < 86 ? .7 : 0, brake: k >= 86 ? 1 : 0 };
    world.beginFrameWindow();
    world.stepFixedSubsteps(scanSubsteps(k, dt, world.fixedDt), command);
    const actualTime = world.getSimTime();
    console.log(k * dt, actualTime, world.getEgoGroundTruthState(k, actualTime).pose);
  }
} finally {
  world.dispose();
}
```

The example uses the default flat support plane. A scene run also needs its static and dynamic geometry registered. The mounted sensor offset in the driving API is relative to the proxy centre of mass. The offline route API refers to the model's body node. The two reference heights are different. Use `physicsMount(type)` when constructing an additional driving sensor at the default optical location.

## Implemented approximations

| Platform | Control law | Simplifications |
| --- | --- | --- |
| Mapping car | Four support rays, tangent-plane drive and braking, a joint longitudinal/lateral force limit and a rate-limited single-track steering target | Estimates normal load from grade and a constant support force. No tyre temperature, wheel inertia, load transfer or articulated suspension |
| Hexacopter | Body-axis collective thrust, gravity compensation, first-order motor lag, tilt-limited velocity command, bounded attitude and yaw torques | Proxy inertia from Rapier, no blade, wind or battery model. The tilt bound limits the command. Impacts can exceed it |
| Rover | Differential speed saturation with forward and lateral feedback on the support plane | Upright rigid body, one support ray, approximate track width, no individual tyre contacts |
| Quadruped | Speed reduction in turns, bounded stance acceleration, slope compensation and 11 mm periodic vertical motion at the mount every 0.41 m | The leg animation is visual. Feet do not solve independent contacts or inverse kinematics. Custom inherits this profile |
| Handheld | Upright capsule, 2.25 m/s² acceleration limit, 32 mm vertical excursion every 0.72 m | No human skeleton, arm articulation or independent head motion |
| Backpack | Upright capsule, 1.8 m/s² acceleration limit, 19 mm vertical excursion every 0.68 m | Represents the operator footprint and a relatively stable torso mount |

Walking excursions are amplitudes. Their envelope decreases toward zero when stationary. The phase is integrated from absolute longitudinal travel. The handheld and backpack proxy radii are 0.24 m and 0.32 m. Their vertical half extents are 0.84 m and 0.88 m. The debug boxes bound the capsules. The optical excursion moves the visible equipment but does not displace the collision proxy. The maximum added vertical mismatch equals the stated amplitude times the configured gait scale.

| Dynamics option | Default | Accepted range |
| --- | ---: | ---: |
| tireMu | 0.95 | 0–2 |
| wheelbaseM | 2.9 | 0.3–10 m |
| maxSteerRad | 0.52 | 0–1.3 rad |
| maxTiltRad | 0.55 | 0–1.2 rad |
| thrustToWeight | 2.1 | 1–6 |
| motorTimeConstantS | 0.055 | 0.001–1 s |
| gaitScale | 1 | 0–2 |

Set `gaitScale` to zero for rigid control runs. The explicit failure mode `crash_fall` removes rotor thrust after a significant obstacle impact. The solver may distribute momentum transfer across iterations. The controller checks the largest reported point impulse and the loss of normal momentum during a closing contact, using the 1.2 N·s threshold for each. Only the raw contact value is logged as the point impulse. The momentum check is approximate when contacts coexist. The existing `stop` mode explicitly damps velocity on impact.

The collision telemetry counts significant substep contacts. Holding throttle against one wall can yield many events. A static contact with a positive closing speed above 1 m/s also counts if the normal speed loss exceeds both 0.5 m/s and 30 m/s² times the fixed step. This secondary test covers split CCD stops where the last manifold impulse alone underreports the impact. Ground-support checks still apply. The count does not measure unique crash incidents.

## Timing and Doppler implications

For a fresh constant-rate sequence, `scanSubsteps` rounds each absolute scan boundary to the nearest physics tick. Tick counts are the difference of consecutive rounded boundaries. The initial frame uses zero steps. The resulting time quantization is at most half a tick, about 4.17 ms at 120 Hz. The browser retains nominal scan timestamps, so this quantization should be included in any timing analysis. The scripted path and existing replay clocks are unchanged.

The velocity at a rigid point equals the velocity of the reference origin plus the cross product of angular velocity and the rotated lever arm. A dynamic actor reports the velocity of its published pivot, typically the bottom centre, after removing the centre-of-mass offset. Driving LiDAR velocity includes the rotating mount and the finite-difference vertical excursion. Acceleration at the optical centre is obtained by differencing that velocity over a physics tick. The optional peak-window acceleration is a collision diagnostic. Feeding a held frame state into the IMU generator cannot reproduce sub-frame impulses. Intra-scan motion still uses constant-twist extrapolation and therefore cannot resolve an entire gait cycle or abrupt collision inside one scan.

## Regression checks

Run `npm test` after installing project dependencies. The new tests in `carrierDynamics.test.ts` and `carrierIntegration.test.ts` cover wheel saturation, friction, reverse steering, motion limits, timing over 100,000 frames per rate, mount motion and its derivative, angular target velocity, braking distance, pitch-to-accelerate flight and hover recovery. Existing collision and model tests retain their original assertions. No road or flight measurements were used to set the coefficients.
