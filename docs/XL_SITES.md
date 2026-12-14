# 大场景驾驶与扫描 | XL driving and scanning

**开始录制前：** 区分场景规模与本次雷达的实际覆盖范围。选择预设后先用短记录核对路面、物体和点云；点云未命中某结构，不能据此推断渲染几何或碰撞体不存在。

点击表内的场景即可从西端出发。在小场地顶部点击 **大场景** 也能切换。先保存当前采集，切换场景会重置轨迹。原来的 Bistro、P02、W01、C03、T04 仍使用各自的模型和实验编号。

Use **Explore XL** in the driving toolbar to enter a larger, separate environment. Save recordings before switching. Choose **Route → Northern circuit → Start Physics Auto-Drive Along Route** for a closed course. The default vehicle starts at the western end heading east. The full-site view has east on the right, the local view has east at the top. Select a road on the overview to snap to it, then switch to the local view for precise edits.

| 场地 / Site | 边界尺寸 / Extent (m) | 直线 / Straight (m) | 北环 / Circuit (m) | 车速设定 / Target (m/s) |
|---|---:|---:|---:|---:|
| [城市路网 / City](https://hsief.github.io/FMCW-simulator/?scene=urban_xl) | 2000 × 1000 | 1800 | 4379 | 10 |
| [集装箱港 / Port](https://hsief.github.io/FMCW-simulator/?scene=port_xl) | 2000 × 800 | 1920 | 4459 | 9 |
| [地下车库 / Garage](https://hsief.github.io/FMCW-simulator/?scene=garage_xl) | 600 × 260 | 560 | 1299 | 4 |
| [物流中心 / Warehouse](https://hsief.github.io/FMCW-simulator/?scene=warehouse_xl) | 600 × 260 | 560 | 1299 | 4 |
| [长隧道 / Tunnel](https://hsief.github.io/FMCW-simulator/?scene=tunnel_xl) | 4000 × 120 | 3960 | 7999 | 14 |

在默认汽车起点点击 **设路线 → 北侧大环线 → 开始沿路线物理自动驾驶**。点击 **采集** 可录制观测，WASD 随时接管。只需测直线漂移时选 **长距离直行**。环线表内长度是含闭合边的航点折线长度，圆整到米。车体实际路程会受进场、转向和到点判定影响。任意位置临时选路和非汽车载体尚未做完整环线验收。

## Geometry and models

- **Urban** has eleven cross streets and five east-west streets with a clock tower, shops, planted areas and parked vehicles. **Port** has nine cross aisles, five freight roads, stacks, ship berths and cranes. **Garage** and **warehouse** share a 5 × 3 through-grid for paired comparisons. Their structures and clearances differ.
- **Tunnel** has three covered intervals along X in metres, [−1800, −850], [−700, 700] and [850, 1800]. Together they provide 3300 m under a roof. The northern return at Y = 50 m is outdoors. A 15 m horizontal scan near X = 0 tests longitudinal invariance. Near X = 311 m, transverse facets become visible. Cables at X = ±1900 m pass above the centreline at 8 m. Their lower surface at Y = 0 is 7.962 m above the road. This is a targeted geometric test. It does not estimate detection probability or SLAM accuracy.
- All five are original deterministic synthetic layouts under the repository MIT licence. They use Three.js primitives, generated albedo and indexed meshes. Spatial batches enable view culling. The complete mesh is loaded in memory and available for LiDAR queries, including outside the visible frustum. The software viewport and maps simplify display. Traffic, machinery, trees and ships in these five layouts are static. The opaque water surface, facade patterns, glazing and canopy envelopes are approximations. Nominal return coefficient 0.56 is synthetic.
- For contact, the authored 320 mm slab is represented by a bounded cuboid with the same top and footprint. All faces with at least one vertex above 2.01 mm enter the obstacle mesh. Painted road markings up to 2 mm stay in the rendered and scanned geometry only. This avoids contacts on paint edges. There is no unbounded support plane. The XL car has passive angular damping 0.35 per second in addition to yaw-rate feedback. Other cars retain the historical 2.6 per second. Keep the site ID, build revision, physics runtime and controller rate fixed for paired experiments.
- Coordinates are local, metric and Z up. No new C++ scene loader or field calibration is implied. Browser mesh coordinates use float32. Controls track waypoints, without general obstacle avoidance. Straight sections of a circuit use targets at most 20 m apart. Corners have nominal radius 12 m with four chord segments per quarter turn.

## Reproduce

~~~sh
bun install --frozen-lockfile
node --import tsx --test src/core/xlRoutes.test.ts src/core/xlDrive.test.ts
~~~

The first suite checks swept clearances across the grid, both reference circuit directions, wheel-track ground probes, first returns, wall impacts and tunnel geometry. The second uses the car from the west spawn, 120 Hz Rapier, 10 Hz control, through route and first circuit rollover. It logs distance at the body origin, collision count and elapsed simulated time. This isolated drive test excludes frame rendering and scan computation. Browser smoke checks in `scripts/validate_pages.cjs` separately open each site with an empty browser profile and require nonzero point counts. They start the tunnel circuit and capture a route screenshot. The published build is identified by [revision.txt](https://hsief.github.io/FMCW-simulator/revision.txt).

### 实测记录

[在线构建与七个入口验证](https://github.com/Hsief/FMCW-simulator/actions/runs/49100996767) · [现场运行截图，构建产物保留 14 天](https://github.com/Hsief/FMCW-simulator/actions/runs/49100996767/artifacts/16670569882)

[GitHub 两圈复测](https://github.com/Hsief/FMCW-simulator/actions/runs/49101066202) 使用提交 `eb64725` 和 Rapier 0.21.0。每次从西端出发，连续完成两次环线航点回绕，按 10 Hz 累加车体原点的水平位移长度。五次试验均无碰撞事件。城市 8,779.93 m、车库 2,622.49 m、仓库 2,622.49 m、港区 8,939.19 m、隧道 16,017.18 m。总计 38,981.27 m，含进场与转弯跟踪偏差。对照测试在五处终点分别确认车辆能被实体墙或卷帘门拦住。

正式构建最初在标线边缘产生非预期接触，原车辆角阻尼还使闭环转向不足。保留了[首次失败记录](https://github.com/Hsief/FMCW-simulator/actions/runs/49100297298)和[相同速度与路线下的对照](https://github.com/Hsief/FMCW-simulator/actions/runs/49100835924)。这些数据只能说明指定仿真条件下的路线通行能力，不能用来推断真实车辆安全性、传感器精度或 SLAM 漂移。
