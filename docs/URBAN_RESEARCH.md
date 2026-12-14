# Urban traffic corridor: recording and evaluating an experiment

For a first run, follow the [short recording and identity check](FIRST_EXPERIMENTS.md#2-save-a-scripted-car-and-a-pedestrian-then-inspect-return-identity). Use this page to design scoring after the three checks pass: repeatable scene, readable sequence, and valid references.

[简体中文](URBAN_RESEARCH.zh-CN.md) · [Experiment workflow](EXPERIMENT_WORKFLOW.md) · [Archive format](datasets.md)

Use the synthetic **Urban traffic corridor** to study a specific question: when a vehicle passes a pedestrian, can a mobile LiDAR system maintain its own pose and distinguish the two road users? A single simulated recording supports two independent checks. Compare estimated poses against the sensor platform's trajectory. Separately, associate the returns on each road user with the scene instance that generated them. These checks assess different outputs: an accurate trajectory does not establish correct object identities.

This guide uses the browser simulator and its JSON archives, not the native generator. The road network is synthetic and does not reproduce a particular city. The default 2 km × 1 km area contains 11 cross streets, 76 vehicles traveling in both directions (`ut_car_00` to `ut_car_75`) and 80 pedestrians on sidewalks (`ut_ped_00` to `ut_ped_79`). These are scene totals, not counts of visible objects in a scan. Actors follow prescribed paths without yielding to the ego vehicle or responding to traffic signals.

## 1. Collect a short sequence

1. In the browser's scene selector, choose **XL · Large sites → Urban traffic corridor** (`urbanTraffic`) and a ground vehicle. Choose an FMCW profile. Record the sensor pose, scan rate, field of view, angular sampling, noise settings and Doppler sign convention. Use **Save → Project .JSON** to save the project configuration (`.fmcwproj.json`) separately.
2. Start **Rec** before entering an intersection. Drive with **W/A/S/D**. Keep a moving vehicle and a pedestrian in the field of view for several scans. Select **Stop** after 5–10 seconds for the first check.
3. Use **Save → Save Full 4D Sequence** to download the complete sequence (`.fmcw4d.json`). Confirm the file in the browser's download list. A project file restores settings; a single point-cloud file does not contain the sequence of instance labels.
4. Reopen the sequence in the Dataset Center. Check that the frame count is nonzero and the timestamps increase. Retain the original file and record its checksum. Replaying this file gives two algorithms the same observations; repeating a manual drive does not.

### Change an actor's motion

The 36 inner-loop cars cruise at 12 m/s and the 40 outer-loop cars at 8 m/s. Both groups slow before turning. Pedestrians reverse along their own sidewalk segments at time-varying speeds. Cruise speed is not the radial velocity observed by the sensor.

To prescribe a vehicle's velocity, select it in Research Mode. In the right-hand object properties, switch **Scripted urban route** to constant velocity, then enter the three velocity components in m/s. Velocity fields are locked on the scripted route because the [trajectory function](../src/core/urbanTraffic.ts) computes both pose and velocity at simulation time. Save the modified project and make a new recording so the two configurations remain distinct.

To add new vehicles or pedestrians without overwriting the preset, open [My scenes](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7). Enter timed waypoints, world positions and headings. Select **Save & apply** to keep the scene in the local library. Added actors retain independent instance IDs. Export a project to transfer the scene and save the full observation sequence separately.

## 2. Separate observations from references

| Purpose | Fields in a frame | How to use them |
|---|---|---|
| Algorithm input | `points`, `imuSamples` | Supply measured coordinates, intensity, timing and, where available, Doppler. Include nominal calibration and the selected sensors only. |
| Pose evaluation | `referencePose`, `referenceVelocityWorld` | Match estimates and references at the same time and for the same body or sensor origin. |
| Return evaluation | `truthLabels[i]` | Pair with `points[i]` **before** sorting, cropping or downsampling. Carry the original indices through each transformation. |
| Existing run | `estimatedPose` | This is an estimate, not a reference or an input to a competing estimator. |

For an exact synthetic recording, check `gtQuality == "exact_gt"` and one label per point. An imported trajectory alone cannot identify the object hit by a ray. `objectId` identifies a scene instance, `isDynamic` describes its motion classification and `isOutlier` flags simulated outliers. Use `trueRange` and `trueDoppler` for measurement checks, not inference. A target moving across the line of sight can have near-zero radial velocity. A stationary building can return nonzero Doppler when the sensor moves. A zero in the ToF Doppler slot represents an unavailable channel.

### Check the recording

Save the following as `check_urban.py` and run `python check_urban.py recording.fmcw4d.json` with Python 3, substituting the downloaded file path. The example loads the entire file into memory, so use a short sequence.

```python
import json, sys
from collections import Counter

with open(sys.argv[1], encoding="utf-8") as stream:
    data = json.load(stream)
if data.get("format") != "fmcw-sim-dataset" or data.get("schemaVersion") != 2:
    raise ValueError("Expected a version 2 full sequence")
frames = data["frames"]
if not frames:
    raise ValueError("Empty recording")
last = float("-inf")
seen = Counter()
for k, f in enumerate(frames):
    points, labels = f["points"], f.get("truthLabels")
    if f["timestamp"] <= last:
        raise ValueError(f"Frame {k}: timestamps must increase")
    last = f["timestamp"]
    if f.get("gtQuality") != "exact_gt" or labels is None or len(points) != len(labels):
        raise ValueError(f"Frame {k}: missing or misaligned labels")
    hits = Counter(t["objectId"] for t in labels
                   if t["objectId"].startswith(("ut_car_", "ut_ped_")))
    seen.update(hits.keys())
    print(k, "vehicles", sum(i.startswith("ut_car_") for i in hits),
          "pedestrians", sum(i.startswith("ut_ped_") for i in hits),
          "returns", sum(hits.values()))
print("Frames with hits per ID:", dict(sorted(seen.items())))
```

Each row reports the frame index, distinct vehicles and pedestrians hit, and their combined return count. The last line gives the number of scans with hits for each ID. A car hit by eight rays in one scan and five in the next contributes two scans, not thirteen. If one class stays at zero, check the scene, field of view and recording interval. These prefixes apply only to the built-in moving actors in this preset.

## 3. Design a controlled comparison

| Question | Hold fixed | Change | Report |
|---|---|---|---|
| Does Doppler help localization? | One archive, initialization, time interval, calibration and estimator settings | Use the same points with and without the Doppler term | Absolute trajectory error, relative pose error at a stated interval, valid poses and runtime |
| Does angular sampling change pedestrian visibility? | Scene, seed, programmed ego trajectory, traffic timing, mounting pose, scan rate, field of view and noise model | One angular sampling setting | Returns per instance per scan, fraction of scans with a hit and missed detections by distance |
| Does the tracker retain identities? | One sequence, same detector outputs, association gate and evaluation interval | Tracking method | Matched and missed instances, false positives and identity switches by class |

For a sensor comparison, generate separate sequences. Check the reference trajectories and actor timing over the common time interval before attributing changes to sampling. Match by time rather than by frame number if scan rates differ. For a Doppler ablation, remove the observation term instead of replacing every velocity by a measured zero. Switching a sensor profile may vary several parameters simultaneously; report that as a profile comparison.

### Localization and mapping

Keep the timestamped pose sequence and the map from each run. Specify the alignment used for trajectory errors and the fraction of matched timestamps. For the map, inspect the same static façade or curb across passes and measure the spread normal to the surface in a fixed region. Report the region and point count. A narrow surface measures local consistency, not global map accuracy. Evaluate the effect of moving objects separately, for example by checking for duplicated vehicle surfaces after motion compensation.

### Vehicle and pedestrian perception

Group labeled hits by frame and instance. Map IDs to the corresponding object type in the scene. Count an instance once per scan, even if several rays hit it. State whether parked vehicles are included. If an actor has no hits, the return labels alone cannot distinguish occlusion, a missed beam or exit from the field of view. Use an independent list of eligible actors for scene-level recall; report hit-conditioned results separately.

For a point-based test, express each prediction as a set of original return indices. Within each frame and class, compute the intersection over union of predicted and reference sets. For example, sort candidate pairs by decreasing overlap and accept each pair at most once at a threshold of 0.5. Count unmatched predictions and references as false positives and misses. For each reference matched in consecutive frames, count a switch when the predicted track ID changes. Report reacquisition after gaps separately. This protocol evaluates **visible instance masks**. For 3D box metrics, evaluate against time-aligned actor poses and dimensions; a box fitted to the visible face of a car is not its full physical extent.

## 4. Preserve the comparison

Keep the software revision, project configuration, original sequence, class mapping, observation-only inputs, algorithm settings, predictions and scoring rules together. Mark which reference fields were withheld from the algorithms. The [algorithm integration guide](algorithm-integration.md) describes trajectory exchange; object predictions and their evaluation use a separate interface defined by the experiment.
