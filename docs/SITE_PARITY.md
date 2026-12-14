# T04 mesh transfer and per-ray verification

**Expected check:** identify matched rays explicitly, separate hits and misses, and then compare distances and velocities on matched returns. The listed Windows result belongs to its fixed scene and revision.

[site_parity.ts](../scripts/site_parity.ts) loads the actual `gallery_t04`
site and verifies that its indexed coordinates and face array are the same
buffers used by the web LiDAR BVH. It exports those buffers after BVH
construction. The native [site driver](../cpp_core/cli/site_parity.cpp)
builds a fresh P1 triangle BVH from this export. The web engine computes
returns with `simulateFmcwScan` and native P1 computes returns independently
with `Simulator::simulate`. Both receive the same firing schedule. The web
engine does not consume native answers or vice versa.

## Run

Install the repository's JavaScript and [native prerequisites](../cpp_core/README.md).
For a single-configuration build, run from the repository root.

```sh
cmake -S cpp_core -B build/site -DCMAKE_BUILD_TYPE=Release
cmake --build build/site --target fmcw_site_parity --parallel
node --import tsx scripts/site_parity.ts build/site/fmcw_site_parity build/t04-run
```

Use `build/site/fmcw_site_parity.exe` for Windows Ninja, or
`build/site/Release/fmcw_site_parity.exe` for a Visual Studio Release build.
The final argument must name a new directory under an existing parent.
Omitting it creates a temporary output directory and prints its path.
Keep generated meshes and native output outside version control.

The script creates `site.ply`, `scans.txt`, `native.json` and `report.json`.
The report records the exact mesh and scan SHA-256 digests, maxima and all
unmatched or out-of-tolerance ray IDs. An invalid geometry, missing wire,
incorrect ring, unmatched ray or numerical discrepancy fails the process.
Replay native inference on the saved files in a shell supporting redirection.

```sh
build/site/fmcw_site_parity build/t04-run/site.ply < build/t04-run/scans.txt > replay.json
```

## File contracts

**Mesh.** A binary little-endian PLY 1.0 file stores metric ENU coordinates.
The sensor mesh has identity world transform. It contains all triangles,
including cable surfaces, rails, vegetation, industrial buildings, roadway and
roof. No simplification, centering or rescaling takes place. The driver
accepts this strict header with decimal vertex and face counts substituted
for V and F. LF and CRLF header lines are accepted.

```text
ply
format binary_little_endian 1.0
comment fmcw-site-v1 ENU metres
element vertex V
property float x
property float y
property float z
element face F
property list uchar uint vertex_indices
end_header
```

The payload comprises V contiguous IEEE-754 float32 XYZ triples, followed by
F records of a single byte equal to 3 and three zero-based uint32 indices.
No record padding is permitted. The driver accepts 1 to 2,000,000 vertices
and 1 to 2,000,000 faces. It rejects bad indices, truncation, nonfinite
coordinates, extra properties and trailing data. The web source coordinates
already have float32 precision. Widening to double in native code preserves
the same values and adds no physical accuracy.

**Schedule.** The driver reads whitespace-separated ASCII from standard
input. The first two tokens are `fmcw-scans-v1` and the number of independent
scans. Each scan starts at t=0 with an identity orientation, zero mount
offset and the LiDAR origin coincident with the body. A scan header is
followed by N beam records in emission order.

```text
N period_s min_m max_m px py pz vx vy vz wx wy wz
dt_s ring ux uy uz
```

Position is in world metres, constant linear velocity in world m/s and
constant angular rate in body rad/s. Beam offsets lie in [0, period) and
the unit vector is in the instantaneous FLU sensor frame. Ring is a
zero-based channel number. The driver accepts 1 to 10,000 scans and 1 to
1,000,000 rays per scan. A static scene has one object ID. Receding Doppler
is positive.

**Native output.** The JSON object has `triangles` and `frames`. A frame is an
array of hit records, each in this order.

```text
[ray_id, ring, t_emit_s, range_m, doppler_mps, x_L, y_L, z_L, x_W, y_W, z_W]
```

These are validation truth records. Missing ray IDs are misses. The web
schedule has unique firing times, so the verifier restores each ID by exact
time lookup after compaction. Native and web hit membership must agree for
every ray. The largest allowed absolute discrepancies are strictly below
$10^{-10}$ m for range and each local or world component, $10^{-10}$ m/s for
Doppler and $10^{-12}$ s for emission time.

## Windows measurement record

Each scan starts at y=0, z=1.8 m with forward speed 4 m/s and yaw rate
0.25 rad/s. The 0.1 s scans cover 180 azimuths and six elevations from
−32° to 37°. Nine additional beams aim toward the three suspended spans,
correcting for motion at emission. There is no implicit ground plane,
range or Doppler noise, or angular jitter. The legacy web grazing cutoff
is 89.5°. No grazing return is exempt from comparison.

| Initial x (m) | Emitted | Matched hits | Shared misses | Wire hits |
|---:|---:|---:|---:|---:|
| −67 | 1,086 | 956 | 130 | 6 |
| 0 | 1,080 | 1,080 | 0 | 0 |
| 46 | 1,083 | 945 | 138 | 3 |
| Total | 3,249 | 2,981 | 268 | 9 |

MSVC Release and Node.js 24 on Windows x64 agreed on every ray for the
77,175-vertex, 49,752-triangle export. Maximum range and component
differences were 1.4211e−14 m, maximum Doppler difference was 1.3323e−15
m/s and maximum timestamp difference was zero. A second run produced
byte-identical reports on this host.

All three radii (12, 24 and 40 mm) were probed at y=−1.37, 0.17 and 1.63 m.
Since the scene is one merged mesh, an independent geometric check requires
the intersection to lie between 0.9 and 1.1 radii from the targeted
centerline sample. This identifies the cable neighborhood despite its
12-sided cross-section, interpolated sag and oblique viewing angle.
The same strict per-ray tolerance applies to these points. The result
establishes agreement on sampled triangles, without establishing the
detectability of a real wire or the fidelity of a physical receiver.

The file digest can vary across versions of geometry generators and BVH
index reordering. Archive the paired mesh and schedule when comparing
builds. The static scene transfer excludes material response, other moving
objects, IMU and the web renderer. See [other parity fixtures](PARITY.md)
for moving targets, mount offsets and the measured IMU convention differences.
