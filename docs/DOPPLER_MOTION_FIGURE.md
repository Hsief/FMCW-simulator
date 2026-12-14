# Capturing motion-induced Doppler

**Expected result:** a capture of the moving platform with signed radial-velocity colours. Preserve the sensor origin and colour limits when making a second capture. The published [multi-sensor example](evidence/softwarex/visual-examples/lidars/README.md) uses a common view; ToF panels do not represent zero measured velocity.

Open the app with `?capture=motion&lang=en`. This loads the Bistro demonstration
with an ego vehicle and independently driven traffic actors.

1. Select **Drive for 2 s**. The ego vehicle is driven with bounded throttle
   through the existing 120 Hz rigid-body solver for twenty 10 Hz scan windows.
   Both the optical-centre position and velocity change. This is simulation time,
   independent of rendering speed. The run stops after the requested interval.
2. Select **Compare this moving frame**. The app retains the actual solved ego
   and actor states, then generates all five scanning profiles at the same scan
   start time. Switching a panel changes its measurements, without advancing the
   state or changing the camera. Frames below 0.5 m/s are rejected.
3. Select panels (a)–(f) to capture the scene and five point clouds. Use a full
   browser screenshot if the speed readout and legend are needed: the older
   canvas-only screenshot button cannot include DOM overlays.
4. **Export motion + points** saves the actual motion frames, poses, velocities,
   target states, all five point sets, truth labels, complete configurations,
   per-ray time metadata, and numerical velocity/target-hit summaries.
5. **Replay captured motion** continuously replays those recorded physics frames
   at 0.5× speed. Its label explicitly distinguishes replay from a new live run.
   The slider selects a recorded frame without fabricating an intermediate pose.
   Reload the page to repeat the demonstration from its initial state.

## What the colours mean

The display uses the measured signed radial velocity in metres per second.
For the default convention,

`v_r = dot(ray_world, velocity_at_hit_world - velocity_optical_centre_world)`.

Negative (approaching) is blue, zero is white, and positive (receding) is red.
The fixed display interval is −6 to +6 m/s; colour saturation never alters the
underlying velocity. The same sRGB palette is used by the WebGL view, software
view, auxiliary view, arrows and legend. A dynamic semantic label never
overrides a velocity colour. ToF profiles are neutral grey and explicitly have
**no Doppler measurement**; their schema's zero placeholders are not measured
zero velocities.

This demonstration disables Doppler white noise, bias, ambiguity, velocity
quantization and injected outliers. Its initial project also disables range and
angular noise and random dropout. The colours therefore show motion-induced
signal. A stationary building normally has a nonzero radial velocity when the
sensor moves; a moving target can have zero radial velocity if its relative
motion is perpendicular to the beam. A forward-facing drive need not contain
both signs and is never recoloured merely to fill the scale.

## Timing and scope

The same physics snapshot is used for the five profiles. The existing sensor
engine propagates the carrier and actor states at each beam time using its
explicit constant-twist model. This is not a claim that a new rigid-body solve
is performed for every beam. The profiles illustrate configurable scan
mechanisms; they are not calibrated replicas of commercial instruments.

The low-speed traffic controller applies bounded forces and balancing torques,
so traffic can move against ground friction while collisions still stop or
deflect it. It does not teleport actors or assign their solved velocities.

Targeted checks:

```bash
bun run lint
node --import tsx --test src/core/dopplerDisplay.test.ts src/core/motionComparison.test.ts src/core/trafficMotion.test.ts
bun run build
```

The motion capture is now included in the unified `main` deployment. Open
`https://hsief.github.io/FMCW-simulator/?capture=motion&lang=en`.
The former preview deployment is retained only as historical evidence; new
builds and the interactive tutorial use the root application and the `main`
source. See the [illustrated capture tutorial](https://hsief.github.io/FMCW-simulator/tutorial/#ch-motion).
