# Web hill meshes and native 6-DoF datasets

**Input and check.** Save the exported site revision and pose sequence. Compare the same ray, time and first intersection after transfer, not only a screenshot. Use [the coordinate contract](SPEC_CONTRACT.md) for frame and unit conventions.

The exporter reads the indexed LiDAR buffers registered by the browser's
`loadModeledSite`. It verifies that these are the actual BVH buffers in the
identity world transform. Each static site is one object with ID 1. Colours,
lights, material responses, collision policies and moving traffic are outside
this geometry transfer. See [route geometry and provenance](HILL_ROUTES.md)
and the [shared T04 exchange format](SITE_PARITY.md).

## Reproduction

From the repository root, use the locked web dependencies, Node 22 and a
Release build of `fmcw_dataset`. Each output directory must be new. Omit
the last argument to export without running the knot checks.

```sh
node --import tsx scripts/export_site.ts alpine_pass alpine build/fmcw_dataset
node --import tsx scripts/export_site.ts ridge_loop ridge build/fmcw_dataset
build/fmcw_dataset --site-mesh alpine/site.ply --trajectory-csv alpine/trajectory.csv \
  --rate 10 --frames 150 --columns 180 --threads 2 --out hairpin
```

The last command produces 15 s of rotating, time-resolved scans on the same
mesh, including the opening hairpin. Select one thread for a build without
OpenMP. With 10 Hz and zero sync offset, full laps take 11,605 or 7,255
frames respectively. Budget disk space before scaling up. Keep `manifest.json`,
`site.ply`, `trajectory.csv`, `LICENSE` and `NOTICE.txt` with the experiment.
The manifest fingerprints both inputs using SHA-256. The dataset CLI
copies the pose CSV and references the imported scene type in its config.
The mesh itself remains in the export folder.

### Geometry and motion contract

- The binary little-endian `fmcw-site-v1` PLY stores float32 XYZ vertices in
  local ENU metres and indexed triangles. C++ preserves each binary32
  coordinate exactly when promoting to double. This does not recover any
  precision lost when the web mesh was constructed. The reader accepts the
  specified PLY subset, checks both counts in 1..2,000,000, finite vertices,
  index bounds, face size, truncation and trailing data.
- The body origin follows centreline pavement stations in the synthetic
  hill model. The CSV schema is `t,x,y,z,qx,qy,qz,qw` with `T_WB` poses.
  At each station the body points uphill or downhill along the route
  tangent. For horizontal grade g and leftward crossfall b the ZYX angles
  are yaw = atan2(ty,tx), pitch = −atan(g), roll = atan(b cos(pitch)).
  This makes the up axis parallel to the normal of the local tangent plane.
  The native lever arm is [0,0,1.65] m in the FLU body. Do not add it twice.
- There is one knot every 0.5 s at about 3 m spacing, with four seconds of
  repeated route context at both ends to place the interpolation boundary
  outside the lap. This prescribes motion for controlled experiments.
  It does not reproduce Rapier dynamics, guarantee exact clearance between
  knots, or survey any real hill.

## Pointwise check on the two full laps

Passing the CLI path runs a 2 Hz custom scan with 15 simultaneous rays per
knot. Three look at the road, twelve alternate above and below the local
horizon. All have zero intra-scan time offset. The script compares
`poses.csv` against the source knots with quaternion sign equivalence.
The web BVH uses those source poses and casts independently of the C++ BVH.
The optical velocity uses native body velocity and the corresponding ideal
gyro sample at that instant, including the rotated angular cross product
with the lever arm. Static Doppler is the negative projection onto the world
ray. This is a test of geometry, conventions and static return projection.
Derivatives are shared. The experiment does not validate the intervening
trajectory, arbitrary motion distortion, a real sensor's noise or material
response. Those claims require additional independent evidence.

Local Windows x64 MSVC Release results with Web TypeScript executed in Node
are shown below. Every ray ID was checked. Invalid transfer was tested by
truncating the file by one byte and requiring CLI failure before output.

| Quantity | Alpine Pass | Ridge Loop |
|---|---:|---:|
| Triangles | 337,008 | 292,824 |
| 3D centreline, m | 6,971.23 | 4,357.13 |
| Pose knots in one lap | 2,321 | 1,451 |
| Emitted | 34,815 | 21,765 |
| Paired hits | 30,896 | 18,670 |
| Paired misses | 3,919 | 3,095 |
| Visibility disagreements | 0 | 0 |
| Road probes with hits | 6,963 / 6,963 | 4,353 / 4,353 |
| Max range difference, m | 5.116e-13 | 1.763e-12 |
| Max 3D hit distance, m | 5.276e-13 | 1.759e-12 |
| Max signed Doppler difference, m/s | 7.994e-15 | 8.882e-15 |

The test writes limits and maxima to `report.json`, the exact unit vectors to
`probes.csv`, and the native streams to `check/`. It requires the position
error below 1e-10 m, each quaternion component error below 1e-12, range
and 3D hit differences below 1e-8 m and Doppler difference below 1e-10 m/s.
See [the timing study](SITE_PERFORMANCE.md) for the rotating scan workload.
