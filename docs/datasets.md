# Data recording, browser storage, and portable archives


[First experiments](FIRST_EXPERIMENTS.md) · [Measurement conventions](SPEC_CONTRACT.md)

**Choose the file by what must survive reopening.** A project restores settings and scripted trajectories; a full recording restores sensor observations and may carry evaluation references; a single-scan file is not a replayable time sequence. Preserve the original archive before resampling or converting it. Never reorder the points without carrying their source indices if you will later compare their reference labels.

## Before you export

For replay, download the **complete sequence**, then reimport it and check that its frame count is nonzero. Save a project configuration separately if you need to reproduce settings. For external evaluation, decide which observations and nominal calibration the estimator needs; retain any reference poses and labels separately rather than treating the full archive as an observation-only bundle. For the native generator, select the [observation-only export](../validation/BLIND.md) instead of passing the entire native output directory. See the [step-by-step experiment workflow](EXPERIMENT_WORKFLOW.md) and [中文说明](EXPERIMENT_WORKFLOW.zh-CN.md).

## Where the web version saves data

The web application has three distinct locations:

1. **Display memory:** recent frames used for rendering and plots. Its size is not the recording length.
2. **This browser's IndexedDB:** database `fmcw-studio-sequences`, scoped to the site origin and browser profile. It contains a small `datasets` catalogue and separate `frames` and `maps` object stores. No recording is uploaded to GitHub or a remote database by this feature.
3. **Downloaded files:** the browser handles the destination and download prompt. Use its Downloads list to confirm completion. Requesting a download is not confirmation that a file was written.

The Dataset Center distinguishes the current memory version from the version committed to IndexedDB. On startup, only saved metadata is restored. **Open / Recover** loads a selected sequence, verifies its hashes, and then makes it available for replay.

During recording, batches of frames and the catalogue's durable frame count are committed atomically. A refresh or crash can recover completed batches; a batch still in memory cannot be recovered. An unfinished recording is labelled as such, with its actually committed frame count. On normal completion the full recording is saved as a completed archive. Quota, blocked-database and unavailable-storage failures are shown; they are not converted into success notices.

Browser storage is not a portable backup: clearing site data, private browsing, quota/eviction policies, changing origin (including port), or changing browser/profile can remove it or make it inaccessible. Download important recordings. `navigator.storage.persist()` can request stronger retention when supported; the application must report the browser's actual response. The storage module also exposes usage/quota estimates, which are estimates rather than guaranteed capacity.

## Recommended complete sequence format

Use **Download full sequence** in the Dataset Center, or the recording Save panel. Import the resulting `.fmcw4d.json` file in the Dataset Center. A `.fmcwproj.json` file is a configuration snapshot and does **not** contain recorded measurements.

The native version 2 archive is:

```json
{
  "format": "fmcw-sim-dataset",
  "schemaVersion": 2,
  "coordinateFrame": "ROS REP-103 (+X forward, +Y left, +Z up)",
  "metadata": {
    "id": "dataset-id",
    "name": "recording",
    "sourceFormat": "recorded_drive",
    "provenance": "recorded_simulation",
    "frameCount": 1,
    "totalPoints": 1,
    "durationSec": 0,
    "dataHash": "sha256-frames-v1:...",
    "integrity": {},
    "calibration": {},
    "recordingConfig": {}
  },
  "frames": [{
    "frameIndex": 0,
    "timestamp": 0,
    "points": [{
      "x": 1,
      "y": 2,
      "z": 3,
      "range": 3.7416573867739413,
      "intensity": 0.7,
      "doppler": -1.2,
      "timestamp": 0.000123456,
      "timestampNs": "123456",
      "timeOffset": 0.000123456,
      "ring": 2,
      "rangeStd": 0.025,
      "dopplerStd": 0.04,
      "sensorId": "fmcw_main"
    }],
    "imuSamples": []
  }]
}
```

This is an illustrative schema, not a ready-to-import fixture: real metadata contains timestamps and the complete integrity/calibration fields, and the hash must be computed from the actual data.

- Points retain all current measurement fields, including optional compensated XYZ, uncertainty and sensor ID.
- Nanosecond timestamps are **decimal strings**. They must never be converted to JavaScript `Number` before being archived. Seconds remain floating point values for existing APIs.
- Frames retain optional `referencePose`, `referenceVelocityWorld`, `estimatedPose`, and `timestampNs`. A `RecordedFrame` conversion additionally retains evaluation-only `groundTruthState`, `truthLabels`, and `gtQuality` if present.
- `estimatedPose` means the original estimate saved with this recording. Replaying a different algorithm produces new results; it does not retroactively change the original estimate.
- IMU samples retain seconds, optional exact nanoseconds, acceleration, angular velocity and sensor ID.
- `metadata.calibration` contains nominal sensor calibration. `recordingConfig` records scene, seed and sensor/platform settings when available.
- Optional `mapPointsWorld` contains XYZ triples, restored as a `Float32Array`.
- Ground truth, reference poses and truth labels are evaluation annotations. They must not be sent as sensor measurements or used as an undisclosed initialization prior.

Version 2 does not round point coordinates or Doppler to a fixed number of decimal places. It preserves the precision already available in JavaScript numbers; it cannot recover precision lost at acquisition or in an earlier format.

### Legacy compatibility

The importer accepts the older `format: "fmcw-sim-dataset-v1"` file with six-column points `[x,y,z,intensity,doppler,timestamp]`, IMU, GT pose/velocity and `slamPose`. Ring, uncertainties, sensor IDs and exact point nanoseconds missing from those files cannot be recovered. The integrity report says so. Old rounded values remain rounded.

Project JSON, unknown archive versions, count mismatches, non-finite measurements, invalid nanosecond strings and checksum mismatches are rejected visibly.

## Full-content hashes and large recordings

`sha256-frames-v1:` is a **SHA-256 manifest root**, not the SHA-256 of the downloaded file bytes and not an authenticity signature:

1. Canonicalize each complete frame (sorted object keys, array order preserved, no numeric rounding), then hash its UTF-8 bytes with WebCrypto SHA-256.
2. Hash every map chunk of 65,536 numeric entries in order.
3. Hash a canonical manifest containing the ordered frame/map hashes, map length, and semantic dataset metadata. Display name, ID, creation date, read-only UI status and the hash itself are excluded.

Every recorded point, IMU sample, optional pose and included metadata field participates. A tiny Doppler, IMU, timestamp or pose change changes the hash. The old `fnv1a_...` function is only a sampled legacy display fingerprint; it is not proof that full datasets are equal.

Downloads use compact JSON assembled from frame/map chunks instead of one giant pretty-printed sequence string. `writeDatasetArchive` can write those same chunks to a writable file sink. The normal browser download fallback still constructs a Blob, and JSON import still parses the whole file in memory. This release therefore does **not** promise arbitrary-size or constant-memory recording/import. Very long recordings should be split into sessions and exported regularly.

Completed IndexedDB replacements are written to a new generation. Catalogue metadata is published only after all frames and maps succeed; a failed replacement leaves the previous committed dataset readable. Individual stored frames also carry SHA-256 checksums. Deleting a dataset removes its catalogue and all stored frame/map generations.

## Other imports and exports

| Format | Import | Scope and limitations |
|---|---|---|
| `.fmcw4d.json` | Native v2 and legacy v1 | Complete sequence, IMU, references/estimates, calibration/configuration when present |
| `.fmcwbin` | Native header and 40-byte records | One scan; exact integer nanoseconds; no IMU, calibration or poses |
| `.bin` | Explicit 4/5/6 float32 stride | Headerless generic XYZ/I/[Doppler]/[seconds]; a native FMCW header is detected and sent to its own decoder |
| `.pcd` | PCD ASCII | One scan. Convert binary or compressed PCD to ASCII before import. |
| `.ply` | PLY ASCII | One scan; optional fields depend on its declared properties |
| `.csv` | Named point columns or configurable mapping | One scan; `timestamp_ns`, `time_offset`, `range_std` and `doppler_std` are recognized |
| IMU `.csv` | Named exported columns or legacy seven numeric columns | Samples are attached by timestamp interval, with unmatched samples counted |
| TUM `.tum` / `.txt` | `timestamp tx ty tz qx qy qz qw` | Timestamp-nearest reference association, not row-number association; unmatched frames remain without reference |
| ROS `.bag` / `.db3` / `.mcap` | Not directly in browser | Requires a local conversion/adapter workflow |

### Native `.fmcwbin` layout

All fields use little-endian encoding:

- Header, 16 bytes: `uint32 magic = 0x464d4357`, `uint32 frameIndex`, `uint32 pointCount`, `uint32 version = 1`.
- Each point, 40 bytes: seven float32 values `x,y,z,intensity,doppler,rangeStd,dopplerStd`; one uint32 `ring`; one signed int64 `timestampNs`.

The decoder checks magic, version, exact file length and finite measurements. Binary v1 stores no independent frame-start timestamp, so the imported frame timestamp and point `timeOffset` use the earliest point timestamp. Use native sequence JSON to preserve the original frame epoch and offsets. Float32 measurement quantization is inherent in this binary format; only the stored int64 timestamp is exact.

### Association and provenance

TUM matching uses half the nominal scan period (0.05 s when unavailable), with a minimum 0.01 s tolerance. It never fills missing references by repeating the last trajectory row. IMU association uses `(previous frame timestamp, current frame timestamp]`; the first frame uses one nominal scan period. Input streams must already share a time base.

The two built-in 45-frame examples are generated **synthetic demonstrations**, not real FMCW-LIO or Boreas-RT downloads. User imports are labelled as user-provided; that label does not independently certify their physical origin. Perturbations create a separate derived dataset. Missing sensor fields remain marked unavailable even where legacy algorithms require a numeric placeholder.

## Implementation and verification

- `src/core/sequenceArchive.ts`: schema, legacy migration, chunked serialization, SHA-256 manifests.
- `src/core/datasetStorage.ts`: lazy catalogue, frame/map IndexedDB stores, incremental recording batches, recovery and deletion.
- `src/core/dataset.ts`: individual scan/IMU/TUM parsers and integrity flags.
- Regression tests cover more than 361 recorded frames, exact nanoseconds, original estimates, maps, hash tampering, malformed binary headers, exported IMU CSV, persistence across reopen, recording recovery and quota-failure rollback.

Run with `node --import tsx --test src/core/sequenceArchive.test.ts src/core/datasetStorage.test.ts`.
