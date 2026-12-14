# Why an extruded tunnel constrains motion differently from a street

The [official odometry comparison](../../OFFICIAL_LIO.md) holds a 55.23 m sensor path fixed. Here the question is which directions its *visible surfaces and beams* constrain. [The calculation](../../../benchmarks/geometry/run.py) reads Level 0 geometry offline. Neither true poses nor surface labels go to the estimator.

## Reproduce

Use the installed native CLI or build it with Eigen available. Keep LF checkouts for the byte hash of the fixed input trajectory. From the project root, on a CPU with Python 3.11 or 3.12, NumPy 1.26.4 and SciPy 1.13.1, run

~~~sh
cmake -S cpp_core -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build --config Release --target fmcw_dataset
python -B benchmarks/geometry/test_geometry.py -v
python -B benchmarks/geometry/run.py --native build/fmcw_dataset --out geometry-run
~~~

On Visual Studio use `build/Release/fmcw_dataset.exe`. The output must be a new directory. Allow 0.6 GB temporary disk space. Two 20 s runs use [the fixed trajectory](../../../cpp_core/cli/imu_start.csv), 10 Hz, 16 rings and 180 columns. The [independent verifier](../../../validation/verify.py) checks all 200 scans per scene, including misses, and the 200 Hz IMU. Only scans 0 to 198 enter the sensitivity analysis, as in the recorded ROS replay. For both scenes the script checks trajectory hashes and return counts against **all** archived [ideal and noisy pairs](../../official/paired.json). It does not rerun odometry.

- [summary.csv](summary.csv) reports median scan statistics, minimum and maximum ranks and total hit counts. The final six columns are arithmetic means of five noisy odometry scores for the full view. The cropped views have no odometry scores.
- [manifest.json](manifest.json) records input, executable, output and script SHA-256 values, numerical checks, software versions, scales and tolerances. The hardware-dependent digests refer to the reported build. Repeated runs with another BLAS or compiler can change floating point rounding and tie handling.
- The command also produces `scans.csv` with all 1,592 scan/view records and signed weakest right-singular vectors. Signs are chosen by the largest absolute component. Directions within a repeated singular subspace need not be unique.

## Two perturbations with different units

For hit $x_i$ in world coordinates, the analytical face normal $n_i$ is obtained by matching the point and its object ID to bounded street boxes, ground, tunnel sides or one of 24 roof chords. See the [surface specification](../../../validation/SCENE.md). The local fit keeps visibility and correspondences fixed. Choose the optical centre $o$ at the nominal scan midpoint as pivot. A common rigid perturbation of the deskewed cloud gives displacement $\delta p+\delta\theta\times(x_i-o)$. Write the state as $[\delta p,L\delta\theta]$ with $L=10$ m, so every coordinate has units of metres. The point-to-plane residual derivative and its RMS-normalized Gram matrix are

$$
J_{g,i}=[n_i^\top,\ ((x_i-o)\times n_i)^\top/L],\qquad
H_g=J_g^\top J_g/N .
$$

The symmetric tunnel crown lies on a mesh edge. At the first run the normal check found this ambiguity in 424 hits across 27 scans. Both incident planes pass the 1 nm surface check. We retain every hit, use chord 11 (zero based) and recompute affected rows with chord 12. No rank changed for any view or scale. The largest shift in any ordered eigenvalue at 10 m was 0.01543 or less. Tests cover the two choices, an incorrect face, finite differences of all six columns, view counts and the axial null direction.

At each actual emission time $t_i$, rotate the unit beam to world direction $u_i$. The static prediction is $-u_i^\top v_L(t_i)$. With the known attitude and time-dependent motion held fixed, a **common additive world velocity error** in m/s produces derivative $-u_i^\top$. Stack the directions as rows of $U$ and define

$$
H_d=U^\top U/N,\qquad \lambda_k(H_d)=\sigma_k(U/\sqrt N)^2 .
$$

This local experiment uses equal weights per visible hit. It compares **directional sensitivity per return**. More returns can still add information. The spectra are sorted from smallest to largest. Rank counts singular values exceeding $10^{-10}$ times the largest. Condition numbers are for the normalized rectangular designs, with an empty field if any scan is singular. These two Gram matrices act on different states and are kept separate. Neither incorporates estimated correspondences, a noise covariance, IMU propagation or filter history.

## Measured geometry

| Scene and view | Hits | Pose rank | Smallest pose eigenvalue | Velocity rank | Smallest velocity singular value | Velocity condition | Mean squared axial beam projection |
|---|---:|---:|---:|---:|---:|---:|---:|
| Street, full | 549,086 | 6 | 0.06791 | 3 | 0.15826 | 4.45 | 0.47564 |
| Tunnel, full | 572,960 | 5 | 0 | 3 | 0.15969 | 4.37 | 0.48614 |
| Tunnel, forward | 98,624 | 5 | 0 | 3 | 0.15967 | 5.89 | 0.87269 |
| Tunnel, both sides | 31,840 | 5 | 0 | 3 | 0.04870 | 20.24 | 0.01257 |
| Tunnel, horizontal | 71,582 | 5 | 0 | 3 | 0.01748 | 40.49 | 0.49823 |

Each crop keeps the original rays and timestamps. Forward uses azimuth within 30° of the front. The two side sectors each span 8° centred at ±90°. Horizontal keeps only elevation rings −1° and +1°. Endpoints are included. The main table uses medians over 199 scans. The CSV includes each street crop as well.

In the tunnel all normals are perpendicular to world $x$. The null direction of the full pose design is exactly axial translation in every scan, including at $L=5$ and $20$ m. Median fractions of lateral, vertical and oblique normals are 56.0%, 15.6% and 28.3%, respectively. The street adds axial faces (median 10.6%) and has full rank for all three scales. Each fraction is summarized independently.

Actual motion bends and rises. For returns with optical speed above 0.5 m/s let $h_i=v_L(t_i)/\|v_L(t_i)\|$. Over the 162 moving scans, the tunnel median of the within-scan mean of $(h_i^\top n_i)^2$ is 0.0147. The corresponding beam statistic $(h_i^\top u_i)^2$ is 0.4871. These measure the sensitivity to translation and velocity errors along the changing travel direction. With side-only beams, the latter falls to 0.00254. Full velocity rank alone misses this change.

## Lever arm, attitude and interpretation

At one instant write $v_B$ in body coordinates, $r=(0,0,1.65)$ m and $U_B$ in the same axes. The Doppler derivative with respect to body translation rate and angular rate is

$$
-U_B[I,\ -[r]_\times],\qquad
[I,\ -[r]_\times]\begin{bmatrix}[r]_\times\\ I\end{bmatrix}=0 .
$$

For example, pitch rate 0.1 rad/s adds 0.165 m/s to the optical centre's forward speed. The same instantaneous projections result from changing forward speed by that amount. A single sensor leaves at least three body-twist directions unconstrained. A frozen-attitude check with the 2,880 nominal directions returns rank three and annihilates the three displayed null columns.

If velocity is expressed in the world frame, $v_B=R_{WB}^\top v_W$. A right attitude perturbation gives $\delta v_B=R_{WB}^\top\delta v_W+[v_B]_\times\delta\theta$. Its contribution to Doppler is coupled to velocity. The gyro constrains angular rate subject to bias and the accelerometer propagates velocity through $\dot v_W=R_{WB}(f_B-b_a)+g_W$. Attitude and biases therefore couple over time. A joint observability calculation would need the transition, measurement covariances and a specific trajectory.

The [five noisy pairs](../../official/level1.csv) give tunnel mean ATE 43.625 m off and 3.746 m on. Mean 1 s translation RPE falls from 5.503 m to 0.388 m, while rotation RPE rises from 0.114° to 0.215°. Mean street ATE changes from 0.217 m to 0.211 m. The tunnel spectra show why optical velocity can help in an axial geometric null direction. They make no prediction of the direction of the rotation error change. The official switch also changes motion compensation, rejection and mapping. Isolating the rotation effect would require separate estimator interventions.
