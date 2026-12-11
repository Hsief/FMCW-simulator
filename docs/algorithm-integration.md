# External algorithms and reproducible offline runs

The browser produces observations. An external algorithm runs as a real local
process implementing the NDJSON protocol below. Full dataset replay can use a
local HTTP bridge or a downloaded archive. Both paths exclude archived reference
poses, object labels, and simulator truth from algorithm requests.

## Implemented scope

| Component | Status |
|---|---|
| bridge/sample_external_slam.py | Runnable pure-Python Cauchy IRLS Doppler translation reference; fixed orientation, no IMU fusion, map, or loop closure. |
| User Python/C++ NDJSON adapters | Real subprocess execution after registration. |
| Official FMCW-LIO, FAST-LIO2, KISS-ICP adapters | Not supplied or validated; registry entries are unimplemented. |
| bridge/example_cpp_adapter.cpp | Binary file decoder, not an NDJSON SLAM worker. |
| bridge/ros2_bag_adapter.py | Bag-reader skeleton; does not convert or replay messages. |

The built-in TypeScript **Reference Doppler–IMU** is a project reference, not
official FMCW-LIO code. The built-in batch benchmark and external replay are
separate runners. No external plugin is silently replaced by a built-in method.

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

## 3. NDJSON worker contract

Read one JSON object per stdin line and emit one object per stdout line. Flush
every reply. All logs go to stderr; plain text on stdout is a protocol error.

- init: {cmd:"init", protocolVersion:2, calibration:SensorCalibration, parameters:{}}
  → reply {ok:true}. Parameters come from the plugin's customParamsJson.
- frame: {cmd:"frame", protocolVersion:2, frameIndex, timestamp, dt, calibration,
  pointFields, points, imuSamples}. Calibration stays fixed for the session.
- shutdown: stop the process. Cancellation/timeouts can terminate directly.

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
node --import tsx --test src/core/externalAlgorithm.test.ts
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
