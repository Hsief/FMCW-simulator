# Controlled Doppler ablation on native scans

**Read this as a fixed-input experiment.** The pairing below tests use or removal of Doppler in a specified estimator. Keep the same geometry, timestamps, valid samples, reference alignment, and initialization; changing to a different scanner would answer another question. For a new run see [the research workflow](EXPERIMENT_WORKFLOW.md).

**Question.** Can the same translation estimator benefit from Doppler in an axially symmetric tunnel yet lose accuracy on a street when a subset of radial velocities shares a coherent error?

In this small synthetic experiment, yes. At 0.1 m/s independent Doppler noise, tunnel velocity RMSE decreased in all five matched trials. In the street fixture a 25% coherent perturbation increased it in all five. These are short constant-translation experiments with an unrobust least-squares estimator. They cannot establish relative performance of physical ToF and FMCW instruments or of full SLAM systems.

## Reproduce

Build the native `fmcw_dataset` target as described in [the native guide](NATIVE_EXPERIMENTS.md). From the repository root run

```sh
python -m unittest discover -s research -p test_controlled.py -v
python research/controlled.py --native build/fmcw_dataset --out controlled-run
```

Use the executable's actual location, including `.exe` on Windows. The destination must be new. For a quick execution check use `--frames 4`. The default is 21 frames. One-second RPE remains empty for fewer than 11 poses. The script launches 15 native processes sequentially. Each writes its scan data into a temporary directory under the output folder. The output manifest records native arguments, software versions, and SHA-256 digests of the executable, observations, paired geometry and scoring poses. Keep this manifest with the four CSVs for a new run. The checked-in reference outputs were produced on Windows using Python 3.12.7, NumPy 1.26.4 and SciPy 1.13.1. The two executable SHA-256 digests were `b100bb94d490592f55f779f98ae9002494e9661ed83cab7103dcffd79a3d2bf1` and `9c48f046bb377685f927267be830c79c051a1ebf75c5538dd69d1d83a624f1f9`. The straight-trajectory fixtures from the trajectory-enabled build and the earlier build matched on [all 45 input hashes](controlled/inputs.csv), all spectral entries and all shared score columns in 180 rows. RPE was added in the second run. Cross-platform floating-point or nearest-neighbour tie differences remain possible.

## Design

- The simulator emits 16 rings by 180 rotating columns at 10 Hz. The sensor moves straight ahead at 5 m/s without rotation, with a fixed 1.65 m vertical lever arm. There are 20 intervals covering 2 s and 10 m between the first and last poses. The last scan extends beyond its start time.
- The native street, extruded tunnel and dynamic street use seeds 17, 43, 113, 271 and 997. Native Level 1 adds 0.02 m range noise with zero dropout, zero range–Doppler correlation and zero added Doppler noise. Each arm sees the same measured geometry, including that noise. All eight shared columns of `obs.csv` and `tof.csv` must match exactly. A mismatch aborts the experiment.
- The estimator receives geometry, timestamps and an optional Doppler vector. It never receives poses, scene identity, actor masks, true hits or the commanded speed. The scorer reads `poses.csv` after all estimates have been computed. Scoring rejects other trajectory types. Each scene and seed is generated once and reused across all 12 arms.
- The six independent-noise arms use standard deviations 0, 0.05, 0.1, 0.2, 0.5 and 1 m/s times a shared vector of standard normal draws per frame. Zero denotes no **additional** Doppler noise. The native observation retains its storage precision and moving actors retain their measured contributions.
- Three stress arms start from the 0.1 m/s condition. A shuffled subset of 10%, 25% or 50% of current returns receives an additional $4u_x$ m/s. The masks are nested by choosing prefixes of the same permutation. This injects the projected velocity of a common +4 m/s motion along x into the radial channel only. It leaves positions, time and visibility unchanged. It must not be interpreted as a physically moving fraction of the scene.
- The separate dynamic fixture has two actual moving rigid vehicles with occlusion and changed geometry. Native logs recorded 2,898 dynamic hits among 58,345 hits per 21-scan run, around 5%. No dynamic labels enter the estimator.
- Two further 0.1 m/s arms keep the full geometry channel and the same Doppler count. One uses $|u_x| \leq \sin(6^\circ)$, selecting near-lateral lines of sight. The other samples uniformly without replacement from all returns. The reference median is 224 radial samples in both. Each condition reuses the same per-ray values before selection.

## Estimator and observability diagnostic

For a current point $q_i$ with within-scan time $t_i$ and its previous nearest neighbour $p_j$ at time $t_j$, let $T=0.1$ s. Given candidate velocity $v$, look for neighbours between $q_i+(T+t_i)v$ and $p_j+t_jv$. For fixed correspondences use

$$
\min_v \sum_{ij}\frac{[n_j^\top(q_i-p_j+(T+t_i-t_j)v)]^2}{(0.04\ \mathrm{m})^2}
+ \alpha\sum_{i\in D}\frac{[d_i+u_i^\top v]^2}{(0.1\ \mathrm{m/s})^2}.
$$

Here $u_i=q_i/\lVert q_i\rVert$, $d_i$ is positive for increasing range, and $\alpha$ is zero or one. We use a zero initial velocity for every scan pair, eight association and least-squares iterations, a 1 m correspondence gate and identical fixed residual scales across all arms. These scales are assumed weights for the experiment. No condition-dependent oracle noise scale, robust rejection of moving targets, map or inertial prior is used. PCA normals are estimated once in the previous uncorrected scan with 12 neighbours within 1.5 m. The second eigenvalue of the unnormalized scatter must exceed 0.005 m² and the smallest must be below 8% of the second. Retaining these normals across the iterations is a local approximation. Association, residual noise and motion distortion can bias the estimates.

The design matrices have rows $A_g=(T+t_i-t_j)n_j^\top/T$ and $A_d=u_i^\top$. [Spectra](controlled/spectra.csv) report the eigenvalues of $A^\top A/N$, the extreme-eigenvalue ratio, the absolute x component of the weakest eigenvector and observation count. Both are dimensionless, per-observation diagnostics at the **same zero-velocity initial linearization**. They are not posterior covariance estimates. The CSV contains medians over frame pairs per seed. Values below are the median over the five seed summaries. A singular ratio is reported as infinite. The solver retains minimum-norm estimates for rank-deficient normal equations, counts them at the last iteration and aborts on insufficient correspondence support or nonfinite solutions.

| Design | Smallest eigenvalue | Condition number | Weak axis, absolute x component |
|---|---:|---:|---:|
| Street geometry | 0.042478 | 15.84 | 0.99987 |
| Tunnel geometry | 0.000671 | 1291.67 | 1.00000 |
| Tunnel full Doppler | 0.025495 | 19.11 | 0.00000 |
| Tunnel broad, matched count | 0.025049 | 20.71 | 0.00980 |
| Tunnel near lateral, matched count | 0.004736 | 204.76 | 1.00000 |

The ideal tunnel is invariant to axial translation. Noisy, sampled normals give a nonzero numerical minimum eigenvalue. The geometry-only endpoint error is approximately the entire distance travelled even though all final normal equations were numerically full rank. Broad Doppler support supplies a complementary direction. Near-lateral Doppler has its weakest axis along the same x direction as tunnel geometry. At the same Doppler count the tunnel velocity RMSE is 0.01664 m/s with broad support and 0.19672 m/s with near-lateral support.

## Results and interpretation

Velocity RMSE is the square root of the mean squared 3-D velocity error over the 20 intervals. ATE uses all 21 poses after starting at the origin, without fitting a transform. RPE is the RMS norm of translation error differences at a 10-frame lag over all 11 pairs. There is no orientation estimation. Values are means over five seeds, ± one sample standard deviation where shown.

| Scene | Geometry only, m/s | Add Doppler, σ = 0.1 m/s | Same noise with 25% radial perturbation, m/s | ATE, geometry → σ = 0.1, m |
|---|---:|---:|---:|---:|
| Street | 0.60518 ± 0.01924 | 0.01283 ± 0.00162 | 1.00544 ± 0.00654 | 0.53154 → 0.00775 |
| Tunnel | 5.00632 ± 0.04432 | 0.00999 ± 0.00111 | 1.00702 ± 0.00732 | 5.86011 → 0.00376 |
| Dynamic street | 0.85660 ± 0.01272 | 0.40852 ± 0.00241 | 1.04723 ± 0.01303 | 0.24590 → 0.19721 |

In the street fixture the 25% stress condition increases velocity RMSE by a paired 0.40026 ± 0.02108 m/s relative to geometry alone. In the tunnel the same intervention still improves over an almost unobservable geometric baseline. These observations concern this weighting and motion model. A robust estimator, inertial prior or different initial velocity can change the comparison. With simulated rigid vehicles the full-channel error is already 0.41035 m/s at zero added Doppler noise. Small fluctuations across Gaussian scales in that case are not evidence that extra noise improves the instrument.

One-second translation RPE decreased from 0.47598 to 0.00592 m in the static street and from 5.01425 to 0.00391 m in the tunnel at 0.1 m/s noise. **In the dynamic street, ATE decreased while RPE increased from 0.21900 to 0.29073 m.** This reversal occurred in all five seeds. The intervals overlap, and the short sequence cannot establish long-term trends.

[All seed-level scores](controlled/scores.csv) and [all conditions](controlled/summary.csv) include the outcomes that worsen performance. A negative paired delta means lower velocity RMSE than geometry alone. Wins count strictly lower velocity RMSE on the same seed. Seeds vary measurement errors on fixed scenes, not independent routes. These results do not test angular observability, timing offset under acceleration, long-run drift or hardware calibration.
