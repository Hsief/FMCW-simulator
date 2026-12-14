# Official FMCW-LIO on matched synthetic observations

**Scope.** The runs below exercise the pinned official FMCW-LIO implementation under specified initial conditions. They are not a comparison across arbitrary sensors. The [current adapters](../integrations/README.md) give reproduction dependencies and distinguish native body output from optical-centre TUM.

[Exact workflow at 84b4019](https://github.com/Hsief/FMCW-simulator/blob/84b40199922fdd848647f898fbc4b90fcadcccac/.github/workflows/odometry-validation.yml) · [Execution and ROS logs](https://github.com/Hsief/FMCW-simulator/actions/runs/49110281101) · [All 12 pairs](official/paired.json) · [Noisy results](official/level1.csv) · [Adapter](FMCW_LIO_INPUT.md)

**Question.** How does enabling the published estimator's Doppler mode affect translation and rotation when the sensor path is held fixed but longitudinal geometric information changes?

## Protocol

1. Use [the same prescribed 6-DoF motion](IMU_START.md) in two static scenes. The street has columns, parked vehicles and recessed façades. The tunnel is extruded along x without axial landmarks in range. The trajectory has a stationary start, acceleration and simultaneous changes in heading, pitch, roll and elevation. It is a prescribed path, independent of wheel contact.
2. Generate 20 s at 10 Hz with 16 rings × 180 columns, receding positive, body-to-optical-centre translation (0, 0, 1.65) m, identity mount rotation, zero synchronization offset and an ideal 200 Hz IMU. Keep one ideal pair per scene. For Level 1 use seeds 17, 43, 113, 271 and 997. The per-point standard deviations are 0.02 m and 0.1 m/s with zero correlation, dropout and added outliers. This is a synthetic stress setting, independent of the [Boreas residual pilot](RESIDUAL_PILOT.zh-CN.md).
3. Reserve scan 199 for both arms. No IMU sample follows its last return. Send all 4,000 measured IMU samples, 199 scans and 549,086 street or 572,960 tunnel points. Check message bytes before replay. Both arms receive exactly the same point fields, including radial velocity.
4. Build [IMRL/FMCW-LIO at 5c21d1b](https://github.com/IMRL/FMCW-LIO/tree/5c21d1bef29a63946c2ef556dc0882fb7868c57e) without modifying its source. Build the required Livox ROS messages separately. Use the pinned ROS Noetic image, structured Aeva base configuration, native calibration overlay, static initializer 2, and no ground-truth display. Keep the reference outside the network-isolated container. Each arm uses a fresh ROS master and output folder. Re-serialize message bodies to ROS 1 bags and verify them on readback. Play at half speed with the official **use_doppler** switch off or on.
5. After replay, [check pairing](../research/paired_lio.py) and [score](../research/score_lio.py) body poses at their actual timestamps using the same natural spline rule as the native generator. Check every timestamp for exact equality across arms. Require finite data and continuous coverage. Only the first reported static pose defines each frame of reference. No trajectory fitting or scale optimization is used. Velocity RMSE compares finite differences of body positions with the analytical spline derivative.
6. Every run produced 193 valid poses from 0.69944444 to 19.89944444 s and 183 one-second RPE pairs. The reference length over the reported times is 55.23193 m. All 24 outputs passed the coverage checks. This measures completion, not tracking quality. The initial independent [street run](https://github.com/Hsief/FMCW-simulator/actions/runs/49109320616/job/151065195936) yielded the same ideal input and estimated TUM hashes for both modes. It does not add an independent route.

## Results

![Matched official modes by scene and seed](official/paired.svg)

Each line connects one input pair. Moving left means less error. Horizontal scales differ by panel. The first point pair in each panel is noiseless and excluded from seed averages.

| Scene | ATE off → on (m) | 1 s translation RPE off → on (m) | 1 s rotation RPE off → on (deg) |
|---|---:|---:|---:|
| Street, ideal | 0.10150 → 0.21136 | 0.01508 → 0.01783 | 0.08558 → 0.13350 |
| Tunnel, ideal | 37.66898 → 4.98050 | 4.59045 → 0.53807 | 0.11864 → 0.50706 |
| Street, Level 1 mean | 0.21657 → 0.21077 | 0.02214 → 0.02107 | 0.13682 → 0.13455 |
| Tunnel, Level 1 mean | 43.62534 → 3.74556 | 5.50334 → 0.38844 | 0.11445 → 0.21543 |

For Level 1 each trial is scored before averaging. Street ATE changed by −0.00580 ± 0.01122 m, with 3/5 improvements. Tunnel ATE changed by −39.87978 ± 1.90548 m, with 5/5 improvements. The ± terms are sample standard deviations of paired differences across noise seeds. Tunnel rotation RPE increased in all five trials. Mean endpoint error divided by path length fell from 167.61% to 10.80% in that tunnel. Even with the improvement, the remaining drift is substantial.

This switch also changes the estimator's compensation, point rejection, geometric update and map logic. This tests the complete official mode. Separating one residual term requires additional instrumentation. The off mode still receives the same IMU and coordinates. No physical ToF sensor was tested. The two noise channels also change together between ideal and Level 1. Do not infer that noise helps the estimator. A single short trajectory repeated with different seeds gives no independent-route confidence interval. See [translation-only controlled experiments](CONTROLLED.md) for a separate, more restricted intervention.

## Reproduction

Run the linked workflow on the named branch or reproduce its shell steps on Linux with Docker. Keep the native reference directories outside the container mounts. The jobs write per-arm TUM files, replay statistics, node logs and parameter dumps. The [street](https://github.com/Hsief/FMCW-simulator/actions/runs/49110281101/artifacts/16674239360) and [tunnel](https://github.com/Hsief/FMCW-simulator/actions/runs/49110281101/artifacts/16674284046) artifacts are temporary. This repository keeps scores and hashes independently of those artifacts.

The archived JSON has one record per line prefixed with PAIRED_SCORE in the two CI job logs, collected into the trials array with run and revision metadata. Recompute the summary from the committed copy with Python 3.11+, Matplotlib and the following command.

~~~sh
python docs/examples/summarize_lio.py docs/official
~~~

The script checks the full scene and seed matrix, distinct observation digests, common trajectory digest, timestamps at both ends and score counts before drawing the figure. The replay scorer checks matching intermediate timestamps directly on TUM files.
