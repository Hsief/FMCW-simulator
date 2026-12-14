# 山地环线与激光验证 | Mountain circuits

**使用前：** 本页记录指定山地环线及其测量实例。若改用其他载体、轨迹、传感器或渲染设置，单独记录这些条件；原跑测结果不直接沿用。[科研实验流程](EXPERIMENT_WORKFLOW.zh-CN.md)说明如何另存原始观测。

[云岭自动驾驶](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1) · [落石防护廊入口](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&fraction=0.696&cruise=1) · [松溪自动驾驶](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1) · [无人机沿线飞行](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&carrier=uav&cruise=1)

![两条环线的平面形状与高程剖面，白点为起点](media/hills.svg)

图中平面各有独立比例尺，白点为起点。高程共用纵轴，0 m 表示各自出发点的路面。里程包含闭合边。坡度取中线高程对水平弧长的导数，百分数与角度不同。

| 量 | 云岭 · 高山发卡弯 | 松溪 · 丘陵连弯 |
|---|---:|---:|
| 场景标识 | `alpine_pass` | `ridge_loop` |
| 三维中线 | 6,971.23 m | 4,357.13 m |
| 最高与最低点高差 | 152.13 m | 79.94 m |
| 累计爬升 | 159.51 m | 85.25 m |
| 纵坡正负变化次数 | 10 | 12 |
| 最大绝对纵坡 | 11.36% | 9.52% |
| 最小水平弯曲半径，约 | 12.0 m | 21.7 m |
| 渲染与传感器三角形数 | 337,008 | 292,824 |

## 体验与采集

- 在 [开发版](https://hsief.github.io/FMCW-simulator/) 点击 **盘山公路**，或从场景菜单直接选云岭、松溪。手动驾驶请省去链接中的 `cruise=1`。曲线内侧可能遮挡前方道路，用 C 切换第一人称、跟随或俯视观察差异。
- 点击右下方 **环线巡航** 启动自动驾驶，用 WASD 接管。右下角显示车辆在中线的投影里程与环线正向纵坡，倒车时仍按路线正向计算。点击 **设路线** 查看全场、跟随地图和航点。
- 点击高程剖面，或聚焦后用方向键和回车跳转。**峰顶**、**谷底** 和 **起点** 可快速切换。跳转会终止当前巡航并重置轨迹，避免把传送混入 IMU 和里程计。采集时锁定跳转。先停止并保存，再试另一段。
- 链接参数 `fraction` 取 0 到 1 之间的数，按约 3 m 间距的中线样点编号比例选择出发点。它与三维里程比例存在小幅差异。用 `fraction=0.696` 可以从云岭第二处防护廊前起步。需要记录输入时保存场景名、代码版本、初始位置、载体、速度、传感器配置和随机种子。
- 导出观测请用 **采集**、停止、**科研 → 数据集**，详情见[操作手册](STUDIO.zh-CN.md)。下文的中线 CSV 属于合成参考几何，不应当作车辆轨迹真值或喂给受测里程计。

## How to drive

[Cloud Pass](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&lang=en) and [Pine Creek](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&lang=en) start at a hairpin approach. Choose **Auto loop** beside the minimap. WASD resumes manual control. The chart shows forward grade and distance along the three-dimensional centreline. Click the profile or choose **Valley** or **Peak** to reset at a different station. Finish recording before moving the vehicle. Append `&cruise=1` to start automatically. Use `&carrier=uav` for a hexacopter.

## 已实现并验证

[发布与测试日志](https://github.com/Hsief/FMCW-simulator/actions/runs/49104973391) · [代码 709247e](https://github.com/Hsief/FMCW-simulator/tree/709247e1973837f037d0e8f0db4916d0ad511e61) · [网页压缩包](https://github.com/Hsief/FMCW-simulator/actions/runs/49104973391/artifacts/16672466900) · [验证数据](https://github.com/Hsief/FMCW-simulator/actions/runs/49104973391/artifacts/16672592141)

[公网 Chromium 实际运行截图](https://github.com/Hsief/FMCW-simulator/actions/runs/49104973391/artifacts/16672712575)包含两条路的起点、巡航、峰顶和防护廊入口。10 个冷启动页面均检查到真实资源请求和非零激光点数。云岭和松溪均在公开页面实测巡航、谷底和峰顶跳转。GitHub Actions 下载可能需要登录，产物保留 14 天。发布校验锁定的稳定版提交为 `0ad94f5`。

GitHub Ubuntu 24.04，锁定依赖，Rapier 0.21.0。120 Hz 刚体积分，10 Hz 控制和采样，每次从路线起点静置 1.5 s 后出发，直到闭合边结束。控制器使用模拟位姿跟踪路线，受测 SLAM 的估计不参与驾驶。水平偏差按车体原点到全部道路中线线段的最小水平距离计算。垂向偏差按车体原点相对当地网格路面高度减去目标高度计算。测绘车目标 0.62 m，无人机 3.50 m。

| 路线与载体 | 仿真时间 s | 采样轨迹 m | 最大水平偏差 m | 最大垂向偏差 m | 碰撞事件 |
|---|---:|---:|---:|---:|---:|
| 云岭测绘车 | 640.1 | 6975.54 | 0.3231 | 0.0143 | 0 |
| 云岭无人机 | 827.6 | 6995.20 | 1.6596 | 0.1250 | 0 |
| 松溪测绘车 | 438.7 | 4361.29 | 0.3815 | 0.0099 | 0 |
| 松溪无人机 | 519.1 | 4379.81 | 1.7357 | 0.1335 | 0 |

- [整圈驾驶](../src/core/hillDrive.test.ts)还测试 8 个坡道出发点的驻车、制动、重新定位与障碍物碰撞。测绘车的速度设定为 11 和 10 m/s，控制器会根据前方弯道减速。无人机的巡航上限为 8.5 m/s。这些是控制跟踪指标，不能替代 ATE、RPE 或定位精度验证。
- [地形拓扑](../src/core/hillMesh.test.ts)逐面检查朝向、共享边方向、内部开裂和重心高度。260,268 个净空检查点覆盖中线两侧各 5.5 m，沿道路每约 1 m 采样一次，横向间隔 0.5 m。云岭两处护廊的最低采样净空为 7.145 m。未对连续空间作安全保证。
- [逐点观测](../src/core/hillEcho.test.ts)在全部 3,772 个断面设置离地 1.8 m 的下视光学头，沿切向以水平速度 8 m/s 运动，每个断面采集三条无噪声光线。令横坡为 b，纵坡为 g，光线偏角为 a，解析距离为 1.8 / (cos a + b sin a)，静止路面的径向速度为 8 g cos a。11,316 条光线的最大绝对差分别为 1.114 × 10⁻⁵ m 以内和 6.78 × 10⁻¹⁵ m/s 以内。这里只检验给定几何模型与数值实现的一致性。
- 云岭取中线样点 1896 至 1939，松溪取 1305 至 1344。从 1.8 m 高处看向离地 0.15 m 的终点，视线分别在 92.82 m 和 71.61 m 处被坡面挡住。把终点抬至 2 m 后，两条视线均畅通。两处都对比渲染网格和传感器 BVH。该测试可超出默认量程，验证几何遮挡。
- 渲染、静态碰撞和回波使用相同三角面。云岭设置两处落石防护廊，松溪有村舍、线杆及三根架空导线。测试检查导线和线间空隙的首个回波。场景标识独立，旧版平地场景的几何不变。

## 复现实验 | Reproduction

Use the branch root with Node 22 and Bun. The optional directory argument writes centreline reference geometry to a new directory. Omit it for timings alone. The last row connects to the first. Angles are radians, height is relative to the route start, positive bank rises to the left, positive curvature turns left.

```sh
bun install --frozen-lockfile
node --import tsx --test src/core/hillMesh.test.ts src/core/hillEcho.test.ts src/core/hillDrive.test.ts
node --import tsx docs/examples/hill_probe.ts road-reference
```

[性能示例](examples/hill_probe.ts)使用相同的 16 × 2048 个方向，出发点高 1.8 m，俯仰 −20° 到 +10°，距离 0.1 到 160 m，预热 2 次后取 7 次中位数。Windows，Ryzen 9 9950X，Node 24.13.0，本地兼容依赖，three-mesh-bvh 0.10.1。建模时间为单次生成、三角网格提取及 BVH 建立，未包括网页资源下载。

| 场景 | 建模与索引 ms | 首次命中数 / 32768 | 射线求交中位数 ms |
|---|---:|---:|---:|
| 既有 XL 城市 | 173.56 | 28454 | 68.58 |
| 云岭 | 538.03 | 30132 | 62.85 |
| 松溪 | 379.02 | 30613 | 57.66 |

三种几何下命中分布不同。以上是纯 CPU 求交负载对照，不含渲染、SLAM、完整测量链或录制，不能直接换算为在线帧率或同场景优化倍数。

## 场景来源与适用范围

- [路线来源](../public/assets/hills/NOTICE.txt)为 Tomislav Bacinger 的 [MIT 许可 GeoJSON](https://github.com/bacinger/f1-circuits/tree/fda4a2f74728fa033c81ba8d3b628966a4a095d2/circuits)。采用斯帕和匈牙利赛道平面坐标，局部投影后弯曲长直线，以 标准差 12 m 的高斯核平滑，并旋转到初始朝向为 +X 的局部 Z 向上坐标系。纵坡用周期谐波合成，横坡依曲率变化，上限 5.5%。边坡、植被、村舍及防护廊均为合成。与原地形的距离误差未知。
- 山路车体以带连续碰撞检测的简化底盘和四轮接地点射线计算载荷。近似离地间隙 0.16 m，每轮弹簧 60 kN/m，阻尼 8 kN·s/m，轮胎共享纵横向附着上限。尚未用实车悬架或轮胎数据标定。其他地面载体仍用已有简化模型。
- 松溪导线采用半径 25 mm 的六边形截面，抛物线弧垂 0.63 m，每跨分六段。分段中心线相对抛物线最大垂直差约 17.5 mm。树冠为不透明多面体，标线与沥青细节仅改变着色，不增加几何厚度。统一回波系数 0.56 尚未实测标定。无 WebGL 时 CPU 路径近似显示颜色和纹理。
- 地形为有限网格，路网边缘向外延展约 800 m，界外无水平托底。没有验证任意越野路线或长时无人值守运行。


这些环线用于验证合成几何、扫描与路线回放。原生 P1 回归检查与此处浏览器环线测试独立；不要用其中一项替代整圈的逐点或真实设备对照。
