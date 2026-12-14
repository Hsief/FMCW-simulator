# External algorithms and reproducible offline runs

Pick one route before running: use **offline replay** for an exported archive, **local HTTP/NDJSON** to return estimates to the workbench, or **ROS 1 offline replay** for the pinned FMCW-LIO adapter. Start from the same observed archive, preserve calibration and point timing, and inspect exit status before importing TUM. See [the bridge wire reference](api-reference.md) for binary integration.

The browser produces observations. Doppler-ICP and Dynamic-ICP run as real local
processes implementing the NDJSON protocol below. Their full dataset replay can
use a local HTTP bridge or a downloaded archive. FMCW-LIO uses a separate complete
sequence replay through the actual upstream ROS 1 node. All paths exclude archived
reference poses, object labels, and simulator truth from algorithm inputs.

## Implemented scope

| Component | Status |
|---|---|
| Doppler-ICP | `integrations/fmcw_adapter.py --algorithm doppler_icp` calls official Open3D 0.19 Doppler ICP. Local NDJSON / offline runner. |
| Dynamic-ICP | The same adapter with `--algorithm dynamic_icp` calls the author's pinned Dynamic-ICP NumPy backend. Local NDJSON / offline runner. |
| FMCW-LIO | `integrations/run_fmcw_lio.py` runs the pinned IMRL/FMCW-LIO ROS 1 node on a complete archive. Offline only; no synchronous NDJSON adapter. |
| bridge/sample_external_slam.py | Runnable pure-Python Cauchy IRLS Doppler translation reference; fixed orientation, no IMU fusion, map, or loop closure. |
| User Python/C++ NDJSON adapters | Real subprocess execution after registration. |
| FAST-LIO2, KISS-ICP adapters | Not supplied; registry entries remain unimplemented. |
| bridge/example_cpp_adapter.cpp | Binary file decoder, not an NDJSON SLAM worker. |
| bridge/ros2_bag_adapter.py | Bag-reader skeleton; does not convert or replay messages. |

The built-in TypeScript **Reference Doppler–IMU** is a project reference, not
official FMCW-LIO code. The built-in batch benchmark and external replay are
separate runners. No external plugin is silently replaced by a built-in method.

## Open-source integrations: archive to TUM and PLY

Run from the repository root. For the two Python ICP integrations, first create
and activate a CPython 3.11 virtual environment. CPython 3.12 also has compatible Open3D wheels on x86_64 Linux and Windows. The pinned Open3D 0.19.0 wheel is not available on stock PyPI for 3.13 or newer. See [the pinned setup](../integrations/README.md#install-the-two-ndjson-backends).

~~~bash
python3.11 -m venv .venv
source .venv/bin/activate
GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt
~~~

After downloading a complete `recording.fmcw4d.json`, either command performs a
real upstream run and records the trajectory, map file and their provenance:

~~~bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/doppler_icp/estimated.tum --command "python3 integrations/fmcw_adapter.py --algorithm doppler_icp" --params integrations/configs/doppler_icp.json --artifact outputs/doppler_icp/map.ply --artifact outputs/doppler_icp/map.ply.run.json

python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/dynamic_icp/estimated.tum --command "python3 integrations/fmcw_adapter.py --algorithm dynamic_icp" --params integrations/configs/dynamic_icp.json --artifact outputs/dynamic_icp/map.ply --artifact outputs/dynamic_icp/map.ply.run.json
~~~

These PLY files accumulate measured scans with upstream estimated poses. They are
not loop-closure maps or simulator-truth maps. Reported ICP velocity is derived
from adjacent estimated poses; its definition is recorded in the adapter manifest.
The TUM can be imported with **Bridge / Export → Import external estimated trajectory**.
The browser does not receive the local PLY through the trajectory protocol.
The adapters preserve previous results: use a fresh `output_map` and
`output_manifest` in the parameter file for each run, and update `--output` and
`--artifact` to match. The browser's selected NDJSON adapter has an editable JSON
parameter field for the current run; the downloaded browser run report records
the actual command and parameters sent to the worker.

For FMCW-LIO, build the pinned official checkout and prepare its ROS 1 environment
using [the integration setup](../integrations/README.md). Then run:

~~~bash
python3 integrations/run_fmcw_lio.py --input recording.fmcw4d.json --output-dir outputs/fmcw_lio --upstream-dir /path/to/FMCW-LIO
~~~

This path produces `estimated.tum` in the LiDAR optical-centre frame and a PLY
accumulated with those estimates. The original upstream IMU/body poses remain in
`results/estimated.tum`; do not import them as optical-centre poses. The algorithm
needs Doppler, per-point timestamps, IMU coverage and its documented initialization
conditions. The registry marks this integration `requires_offline`, and the browser
will not try to launch it as an NDJSON worker.

Upstreams are [Open3D v0.19.0](https://github.com/isl-org/Open3D/tree/v0.19.0),
[Dynamic-ICP 4e01713](https://github.com/JMUWRobotics/Dynamic-ICP/tree/4e01713e6c74df20dd1ce9c7bebad268f1f96168),
and [FMCW-LIO 5c21d1b](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e).
Missing installations or invalid inputs fail explicitly; the adapters never fall
back to the project's Doppler translation example. Consult the integration's run
manifest and validation results for the exact environment and tested scope.

## 1. Browser archive → offline algorithm → TUM → browser

1. Record a sequence, stop recording, and select the full archive in Dataset Center.
2. Download its .fmcw4d.json file. A .fmcwproj.json contains project configuration,
   not the sensor sequence.
3. From the repository root:

~~~bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/reference.tum
~~~

4. Import the resulting TUM using **Bridge / Export → Import external estimated
   trajectory**. It is an estimate, not replacement reference truth. Timestamps
   must strictly increase; rows are not associated with ground truth by index.

The overlay associates estimates with observations by nearest timestamp within
20 ms, one to one, processing the smallest time differences first. A dataset
frame cannot be reused. A sequence with no matches is rejected. The overlay does
not transform, align or optimize positions, and imported estimates never become
reference truth. A trajectory in a different world frame can appear offset even
when timestamp association succeeds; this view alone is not an ATE/RPE score.

No HTTP bridge is needed. The actual reference subprocess receives every frame.
The first frame has dt=0; later intervals come from real frame timestamps. The
.tum.run.json report records requested/processed counts, nominal calibration,
command, source-file SHA-256 and output-file SHA-256. A failed run leaves only a
clearly named .partial trajectory.

The script reads current fmcw-sim-dataset schemaVersion 2 and legacy
fmcw-sim-dataset-v1. Legacy rounding/missing fields cannot be recovered and are
reported. JSON is loaded into Python memory before replay; this is not streaming
JSON ingestion. Very large recordings need sufficient RAM.

Custom adapter:

~~~bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/custom.tum --command "python3 bridge/my_adapter.py" --exec-dir .
~~~

Calibration comes from metadata.calibration. The optional --calibration argument
accepts a nominal SensorCalibration JSON object or the simulator's calibration
export containing a nested calibration field. Unknown overrides fail explicitly.
Only the translation reference may use a legacy
archive's scan rate and Doppler sign without extrinsics, since it does not use IMU.

`--params` accepts a JSON object file or an inline JSON object and forwards it
unchanged in the worker's `init.parameters`. The run report records the parameters
and the parameter file's SHA-256 when applicable. Use the same configuration in
the browser plugin's JSON parameters to reproduce a run.

`--artifact PATH` can be repeated to name expected local adapter outputs. Relative
paths are resolved against the worker's working directory. This flag **does not
generate a map**: the adapter's `output_map` / `output_manifest` parameters control
where it writes files. The runner waits for a successful shutdown acknowledgement,
then requires each artifact to exist and have been created or updated during the
run. Missing or unchanged old files cause failure and leave only the `.partial`
trajectory. Successful run reports record actual absolute paths, byte counts and
SHA-256 hashes; no map is fabricated or transported to the browser.

## 2. Browser-to-local replay

~~~bash
python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --exec-dir . --allowed-origin https://hsief.github.io
~~~

Run this from the repository root. The extra origin allows the published GitHub
Pages application. For another deployment, use its exact origin (no URL path).
Local origins on ports 3000 and 5173 are allowed by default. Browser local-network
permissions can still block a connection; use localhost or the offline workflow
when this happens.

Paste the startup FMCW_BRIDGE_TOKEN into Bridge / Export and check the connection.
The token stays in page memory. Select an external adapter in Algorithms and a full
dataset in Dataset Center, then click **Run selected full dataset**. Registration,
session start, sequential frame requests, cancellation, session stop, progress,
and TUM/run-report downloads are implemented. The next frame waits for the previous
result. Cancelled runs are labelled partial. Download the run record and estimated
TUM before choosing **Overlay in workbench**. Input comes from the selected full
dataset, not the rolling viewport cache. The initial frame may have an empty IMU
packet because there is no preceding integration interval; IMU-dependent adapters
require samples in every subsequent interval.
The browser checks the selected archive's sensor fields and nominal calibration.
It does not fill missing archived calibration with the current simulator settings.
Missing Doppler or required IMU blocks external execution; there is no silent
fallback to a different sensor model or built-in algorithm.

## 3. NDJSON worker contract

Read one JSON object per stdin line and emit one object per stdout line. Flush
every reply. All logs go to stderr; plain text on stdout is a protocol error.

- init: {cmd:"init", protocolVersion:2, calibration:SensorCalibration, parameters:{}}
  → reply {ok:true}. Parameters come from the plugin's customParamsJson.
- frame: {cmd:"frame", protocolVersion:2, frameIndex, timestamp, dt, calibration,
  pointFields, points, imuSamples}. Calibration stays fixed for the session.
- shutdown: stop the process. A file-producing worker used with `--artifact` must
  finish writing its files before replying `{ok:true}`. Cancellation/timeouts can
  terminate directly; such termination does not certify complete map output.

Worker point rows follow this explicit pointFields order:

~~~text
x, y, z, intensity, doppler, ring, timestampNs,
rangeStd, dopplerStd, timestamp, timeOffset, range, sensorId
~~~

The first seven columns preserve the old ordering. Missing uncertainties are null.
IMU entries are complete objects: {timestamp,timestampNs,accel:{x,y,z},
gyro:{x,y,z},sensorId}. Nanoseconds are decimal integer strings, preserving int64
values outside JavaScript's exact integer range. Points are in the LiDAR frame.
Units: metres, m/s, m/s², rad/s; quaternion order x,y,z,w.
extrinsicLidarInImu maps LiDAR coordinates to the IMU frame.
approaching_negative means decreasing range has negative Doppler;
approaching_positive reverses the sign. Select the appropriate main/auxiliary
sensor IDs in your adapter.

A successful frame reply:

~~~json
{"ok":true,"pose":{"position":{"x":0,"y":0,"z":0},"quaternion":{"x":0,"y":0,"z":0,"w":1}},"velocityBody":{"x":0,"y":0,"z":0},"inlierRatio":0.9}
~~~

Pose is mandatory: estimated LiDAR optical-centre pose in the algorithm's fixed
world frame. Velocity and inlierRatio are optional. Maps/covariances are not
transported by this protocol. Non-finite values, quaternion norm error above 1e-3,
or invalid ratios are rejected. Small quaternion norm errors are normalized.
Return {ok:false,error:"reason"} on failure. Do not substitute truth for an estimate.

## 4. HTTP/binary transport

| Endpoint | Operation |
|---|---|
| GET /health | Availability and registered IDs. A supplied token is checked. |
| POST /algorithms/register | Concrete NDJSON command and workingDir |
| POST /session/start | {pluginId,calibration}, starts a real worker |
| POST /session/{id}/frame | JSON named-field point objects plus full imuSamples, frameIndex, timestamp, dt |
| POST /session/{id}/frame_bin | Cloud and complete metadata envelope |
| POST /session/{id}/stop | Terminate worker and remove session |

The browser dataset runner uses JSON to preserve archive numbers. Binary mode
uses Content-Type application/x-fmcw-frame-with-metadata:
uint32 little-endian metadata byte length, UTF-8 metadata JSON, then the existing
.fmcwbin bytes. Metadata contains protocolVersion:2, timestamp, dt, full imuSamples,
pointTimeOffsets and pointSensorIds. The cloud header is 16 bytes <IIII>:
magic 0x464D4357, frameIndex, count, version=1. Records are 40 bytes <fffffffIq>:
x,y,z,intensity,doppler,rangeStd,dopplerStd (float32), ring (uint32), timestamp (int64).

Binary scalars are float32, not a lossless representation of arbitrary JavaScript
doubles; integer nanoseconds are preserved. Legacy raw application/octet-stream
frames remain supported without IMU. A positive X-Imu-Count with no actual IMU
samples is rejected instead of pretending the IMU was transferred.

## 5. Boundaries and tests

The bridge binds to loopback, authenticates mutations/sensitive reads with a Bearer
token, checks exact origins, and starts commands with shell=False. Scripts,
executables and workingDir must be within --exec-dir. This is an execution boundary,
not an operating-system sandbox for untrusted code. Register adapters you trust.

Limits: 16 MiB/request, 400,000 points/frame, one in-flight frame/session (HTTP 409
on overlap), and a worker timeout covering stdin writing and stdout reading.
Oversize frames fail explicitly; no points are silently dropped.

~~~bash
python3 bridge/test_bridge.py
python3 bridge/test_run_dataset.py
node --import tsx --test src/core/externalAlgorithm.test.ts src/core/algorithmRegistry.test.ts
node --import tsx scripts/validate_external_replay.mjs
~~~

Tests cover real subprocess execution, complete JSON/binary IMU and uncertainties,
nanosecond preservation, exclusion of reference data, malformed output, timeout
cleanup, cancellation, and a 365-frame offline replay with nonuniform timestamps.
The replay script also starts a temporary loopback bridge and compares each pose
against the same sequence processed by the offline CLI, within TUM rounding.
They validate the adapter path, not the scientific accuracy of native SLAM.

Docker:

~~~bash
docker build -f bridge/Dockerfile -t fmcw-sim-bridge .
docker run --rm -p 127.0.0.1:8765:8765 fmcw-sim-bridge
~~~

The container explicitly allows its internal non-loopback bind; publish only on
host loopback. For the published frontend, append a bridge command including
--allowed-origin https://hsief.github.io. Docker and ROS2 were not validated by
the Python stdlib tests.
