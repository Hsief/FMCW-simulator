# Independent first-hit reference for the native fixtures

`oracle_scene.first_hit(scene, frames, rate, t, origins, directions)` accepts
the complete run length, rate in Hz, a vector of **actual emission times**
in seconds and two N×3 arrays in ENU metres and unit world directions.
The supplied time already includes the sensor clock offset. Each ray returns
a distance, an integer ID and the velocity of the material at the hit in
world m/s. A miss is (+∞, 0, zero velocity). Reconstruct world XYZ only
at finite ranges using `origins + range[:,None] * directions`. For ideal
static/rigid translation the expected signed Doppler is
`dot(target_velocity - optical_velocity, direction)` at the same instant.

The module imports only NumPy and the Python standard library. No generated
scan, mesh, ground truth, native library, or acceleration structure is an
input. Fixture dimensions and ID numbering are shared specifications with
the native CLI. This tests the implementation of the specified scene, not
whether the specification faithfully models a real environment.

## Construction

- All three sites share a finite horizontal ground patch, ID 1, with
  −12 ≤ y ≤ 12 and −310 ≤ x ≤ 310 + 5 frames/rate. This same axial
  interval bounds the two tunnel sides, the 24 roof chords and the raised
  walks. The tunnel has no end caps.
- The tunnel has walls at y = ±5.5 up to z = 2.8 (ID 2). Scale its cross
  section to `a=y/5.5, b=(z-2.8)/3.4`. For each sector k in 0…23, rotate
  these coordinates through −(2k+1)π/48. The roof facet is the finite
  line at first coordinate cos(π/48), absolute second coordinate at most
  sin(π/48), ID 3. A 2e−15 guard on the latter dimensionless test covers
  rounding at a shared vertex. The roof consists of these chords, with
  no smooth-ellipse substitution.
- Street and dynamic scenes use closed box surfaces. Each slab includes
  its boundary. Parallel axes outside a slab rule out the box. If the
  nearest face precedes the range gate, the exit is tested instead. The
  calculation retains separate interior faces where boxes overlap.
  For negative-side block k, the building ID is 10 + 2k + floor(2k/3),
  the lamp ID is one greater, and a parked car occupies the next ID when
  k is not divisible by three. The positive row begins at the next
  unassigned ID. Building, post and awning share an ID. A conservative
  envelope filters candidate rays per block before individual slab tests.
  Memory is bounded by processing up to 8,192 rays per chunk.
- In the dynamic fixture the oncoming actor (1,000,000) is centred at
  (16−4t, 3.5) and moves at −4 m/s in X. Its heading reverses the
  asymmetric upper box. The leader (1,000,001) is at (11+5.8t, 0)
  and moves at +5.8 m/s in X. Both vehicles translate without rotating.
  All other surface velocities are zero.
- The minimum admissible forward intersection in [0.05, 300] m wins.
  Exactly equal distances favour the smaller ID. A tunnel side that
  intersects exactly at z = 2.8 supplies the shared endpoint parameter
  to the adjoining roof chord to avoid a one-ULP trigonometric tie.
  A ray lying within a surface plane has no unique transverse intersection.
  Avoid relying on native triangle edge order for such degenerate cases.
  The reference performs no ray perturbation or filtering by native hits.

## Checks

Run `python -m unittest validation.test_scene -v`. The hand-computed tests
cover inside-box and near-gate exits, IDs and shared faces, the chord
midpoint, tunnel apex, finite extents, moving targets, misses and bad input.

A separate local Windows Release check used the CLI's straight trajectory,
Level 0, 10 Hz, 19 azimuth columns and 16 rings. For each frame i, column j
and ring k the independent input was t = 0.1 i + 0.1 j/19, origin
(5t,0,1.65), azimuth 2πj/19 and elevation (−15 + 2k) degrees. Native
truth was used only for comparison after reconstructing the rays. Match
rows by (frame, ray_id) with ray_id = 16j + k, treating every absent
index as a native miss.

| Duration | Scene | Rays | Hits | Moving hits | Max range difference (m) |
|---|---|---:|---:|---:|---:|
| 5 s | street | 15,200 | 14,502 | 0 | 1.60e−14 |
| 5 s | dynamic | 15,200 | 14,502 | 605 | 1.60e−14 |
| 5 s | tunnel | 15,200 | 15,200 | 0 | 1.14e−13 |
| 20 s | street | 60,800 | 58,211 | 0 | 1.78e−14 |
| 20 s | dynamic | 60,800 | 58,211 | 965 | 1.78e−14 |
| 20 s | tunnel | 60,800 | 60,800 | 0 | 5.69e−14 |

All six comparisons agreed on the sets of hit IDs, target labels and
world velocities. The maximum absolute error in any hit XYZ component
was 1.14e−13 m. The two durations share an initial trajectory segment
and must not be treated as independent real-world trials.
