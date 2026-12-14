# 开源算法与自定义接入

<figure class="screenshot"><button type="button" aria-label="放大：算法中心中已接入的上游条目。浏览器内参考算法、NDJSON 上游后端和离线 ROS 方法有明确运行方式。"><img src="images/upstream-algorithms.jpg" alt="算法中心中已接入的上游条目。浏览器内参考算法、NDJSON 上游后端和离线 ROS 方法有明确运行方式。" loading="lazy" width="1363" height="936"></button><figcaption>算法中心中已接入的上游条目。浏览器内参考算法、NDJSON 上游后端和离线 ROS 方法有明确运行方式。 </figcaption></figure>
## 8. 运行三种真实开源 FMCW LiDAR 算法

### 8.1 先选择路线：网页桥接还是离线文件

| 方法 | 真实实现 | 必须输入 | 启动方式 | 主要输出 |
|---|---|---|---|---|
| Doppler-ICP / DICP | 官方 Open3D 0.19.0 的 DICP API | XYZ、逐点径向速度、扫描时间、声明符号与名义标定 | NDJSON，本地桥接或离线 runner | 光心 TUM、由估计累积的 PLY、运行清单 |
| Dynamic-ICP | JMUWRobotics 作者代码，固定 `4e01713e6c74df20dd1ce9c7bebad268f1f96168`，NumPy 后端 | XYZ、Doppler、原始 LOS、可用逐点时间 | 同上 | 光心 TUM、估计累积 PLY、配准诊断 |
| FMCW-LIO | IMRL 原版 C++，固定 `5c21d1bef29a63946c2ef556dc0882fb7868c57e` | FMCW、逐点时间、实际 IMU、名义 LiDAR→IMU 标定、满足初始化的序列 | 独立 ROS1 Noetic 离线整段回放 | 官方身体位姿、转换后的光心 TUM、估计累积 PLY |

DICP 与 Dynamic-ICP 是配准/里程计后端，本适配器按估计位姿累积地图，没有新增回环。FMCW-LIO 本身有原生建图模块；统一输出 `map.ply` 则是后处理累积的原始观测，不是声称上游内部的去畸变 PCD。三者是 FMCW **激光雷达** 算法。

### 8.2 安装并检查两个 Python 上游

DICP 与 Dynamic-ICP 的固定依赖建议使用 CPython 3.11。Open3D 0.19.0 也为 Linux 和 Windows x86_64 提供 CPython 3.12 预编译包；CPython 3.13 或更新版本无法直接从 PyPI 安装这套依赖。此限制仅适用于这两个 Python 适配器，不适用于独立网页启动器或 ROS 1 的 FMCW-LIO 流程。

Linux/WSL，从源码或集成包根目录：

```bash
python3.11 -m venv integrations/.venv
source integrations/.venv/bin/activate
GIT_LFS_SKIP_SMUDGE=1 python3 -m pip install -r integrations/requirements.txt
python3 integrations/fmcw_adapter.py --algorithm doppler_icp --check
python3 integrations/fmcw_adapter.py --algorithm dynamic_icp --check
```

Windows PowerShell 的环境激活方式为：

```powershell
py -3.11 -m venv integrations/.venv
.\integrations\.venv\Scripts\Activate.ps1
$env:GIT_LFS_SKIP_SMUDGE='1'
python -m pip install -r integrations/requirements.txt
python integrations/fmcw_adapter.py --algorithm doppler_icp --check
python integrations/fmcw_adapter.py --algorithm dynamic_icp --check
```

Windows 的上游依赖安装取决于对应 Python 的 wheel；已执行的上游集成验证以 Linux 为主。如遇缺少 wheel 或本地编译依赖，使用 WSL/Linux，不能将导入失败当作算法运行成功。固定依赖包括 `numpy 2.3.5`、`scipy 1.17.0`、`scikit-learn 1.6.1`、`hdbscan 0.8.40`、`open3d 0.19.0` 和作者 Dynamic-ICP 的固定 Git 提交；不得任意升级某一项后仍声称与该配置完全一致。

`--check` 应打印真实导入版本/来源；不会自动切到同名内部算法。Dynamic-ICP 来自不相符提交、作者核心文件被改动或导入到了别的同名包时会报错。安装与启动桥接必须在同一个 Python 环境。

### 8.3 离线运行：完整归档到 TUM + PLY

先在数据集中心下载 `recording.fmcw4d.json`，确保有可用 Doppler 与名义标定。推荐先走该流程，不需要启动 HTTP 服务器。

```bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json \
  --output outputs/doppler_icp/estimated.tum \
  --command "python3 integrations/fmcw_adapter.py --algorithm doppler_icp" \
  --params integrations/configs/doppler_icp.json \
  --artifact outputs/doppler_icp/map.ply \
  --artifact outputs/doppler_icp/map.ply.run.json

python3 bridge/run_dataset.py --input recording.fmcw4d.json \
  --output outputs/dynamic_icp/estimated.tum \
  --command "python3 integrations/fmcw_adapter.py --algorithm dynamic_icp" \
  --params integrations/configs/dynamic_icp.json \
  --artifact outputs/dynamic_icp/map.ply \
  --artifact outputs/dynamic_icp/map.ply.run.json
```

PowerShell 中可将整条命令放一行，或用反引号续行；不得直接复制 bash 的反斜杠续行。激活环境中的 `python3` 在 Windows 上未必存在，可统一改成 `python`。

默认参数文件如下，Dynamic-ICP 使用对应目录名：

```json
{
  "output_map": "outputs/doppler_icp/map.ply",
  "output_manifest": "outputs/doppler_icp/map.ply.run.json",
  "map_voxel_size": 0.15,
  "sensor_id": "fmcw_main",
  "config": {}
}
```

| 参数 / 开关 | 解释 |
|---|---|
| `--input` | 完整浏览器观测归档，不是项目快照 |
| `--output` | 估计 TUM；报告为同名 `.run.json`，例如 `estimated.tum.run.json` |
| `--command` | 真正 NDJSON 子进程命令，非 shell 脚本串 |
| `--params` | JSON 对象文件或内联 JSON，原样传到 `init.parameters` |
| `--artifact` | 可重复；等待上游关闭确认后，核验指定文件本次确实生成/更新；它本身不产生地图 |
| `--exec-dir` / `--working-dir` | 允许执行根目录和相对工作目录，具体以 `--help` 为准 |
| `--calibration nominal.json` | 显式提供已确认的名义标定，用于缺失标定的旧归档；不自动使用当前 UI 参数 |
| `output_map` / `output_manifest` | worker 实际写入 PLY 和清单的本地路径 |
| `map_voxel_size` | 地图体素大小，默认 0.15 m，影响点数；保留每格的原始观测点而非用真值替代 |
| `sensor_id` | 默认且当前只接受 `fmcw_main`；ToF 不可充当 Doppler 源 |
| `config` | 真正上游的数值配置；未知键报错，不接受参考轨迹或真值初值 |

**Doppler-ICP 的 `config` 参数**：以下是本适配器接受的全部键。留空 `{}` 使用表中默认值，实际采用值写入运行清单。`voxel_size` 是配准输入下采样，与外层 `map_voxel_size` 的输出地图处理分开。

| `config` 键 | 默认 | 用途与接受范围 |
|---|---:|---|
| `voxel_size` | 0.15 m | 非负；对配准观测做体素筛选，保留原始回波 |
| `max_correspondence_distance` | 0.3 m | 正数；几何对应距离门限 |
| `max_iterations` | 100 | 正整数；迭代上限 |
| `tolerance` | 1e-6 | 正数；收敛容差 |
| `normal_radius` | 10.0 m | 正数；目标法线估计邻域半径 |
| `normal_max_nn` | 30 | 正整数；法线估计最大邻居数 |
| `lambda_doppler` | 0.01 | 严格在 0 与 1 之间；Doppler 项权重 |
| `reject_dynamic_outliers` | true | 布尔值；启用 Doppler 动态离群剔除 |
| `doppler_outlier_threshold` | 2.0 m/s | 正数；Doppler 离群门限 |
| `outlier_rejection_min_iteration` | 2 | 非负整数；从该迭代开始剔除 |
| `geometric_robust_loss_min_iteration` | 0 | 非负整数；从该迭代开始几何鲁棒损失 |
| `doppler_robust_loss_min_iteration` | 2 | 非负整数；从该迭代开始 Doppler 鲁棒损失 |
| `geometric_k` | 0.5 | 正数；几何鲁棒核尺度 |
| `doppler_k` | 0.2 | 正数；Doppler 鲁棒核尺度 |

Dynamic-ICP 的 `config` 交给固定作者版本的 `Config`；例如 `{"deskew": true}` 启用作者代码按估计运动去畸变。它的字段与 DICP 不互通，未知键会报错；使用本次 manifest 中记录的作者默认配置复现，不把模拟器真值作为初值。FMCW-LIO 使用官方 ROS 参数文件和离线入口，不经这里的 JSON 配准参数页面运行。

再次运行必须换新输出目录，并同时修改参数文件里的两条输出路径及 `--output/--artifact`。worker 拒绝覆盖旧图，runner 也拒绝把陈旧文件当本次新结果。

正常完成后检查 TUM、PLY、两个运行 JSON 和终端退出码；`.partial` 表示中途中断或失败，不能写成完整结果。PLY 文件保留本机，用支持 binary little-endian PLY 的点云软件查看；轨迹通过轨迹导入入口加载到网页。地图可能有动态物体拖尾与扫描畸变，应结合 manifest 的 limitations 解读。

### 8.4 网页连接本地算法服务

1. 激活刚才安装上游依赖的虚拟环境，在项目根目录启动：

```bash
python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --exec-dir . --allowed-origin https://hsief.github.io
```

2. 复制启动终端输出的 `FMCW_BRIDGE_TOKEN`。在 **桥接导出 → 本地科研桥接服务** 填 URL `http://127.0.0.1:8765` 和 token，点击 **检测连接**。
3. 出现 `CONNECTED` 后核对 Platform、Python 和注册 ID。ROS2/GPU 探测只是环境信息，不说明选中的算法一定使用它们。
4. 在 **数据集** 页选中已加载的完整归档。打开 **算法**，在 DICP 或 Dynamic-ICP 卡片点 **选中并打开数据集运行**；也可在导出页的 **选择已实现的外部适配器** 下拉框选择。
5. 检查字段警告和 **当前运行参数 JSON（记录在运行报告中）**。每次给 `output_map/output_manifest` 选择新的本地文件名。
6. 点击 **运行选中的完整数据集**。页面按实际时间顺序逐帧发送，一帧返回后再发下一帧，显示完成帧数。
7. 需要中止时点 **停止**。已收到的估计会保留为部分结果；强制终止不保证地图完成写盘。
8. 完成后先点 **下载估计 TUM** 和 **下载运行记录**，再点 **在工作台叠加轨迹**；叠加会切换页面。

默认允许 `localhost/127.0.0.1` 的 3000 和 5173 端口。其他站点使用准确的 `--allowed-origin`，只包含 scheme/host/port，不带 `/FMCW-simulator/` 路径。正确参数名是 `--allowed-origin`，不是旧说明中的 `--allow-origin`。令牌只在页面内存保存，刷新后需重新填写；不应将它放入分享链接。浏览器本地网络权限可能阻止在线 HTTPS 页面访问本机 HTTP 服务，此时采用本地前端或离线流程。

### 8.5 把外部估计放回工作台

1. 在数据集中心先选中产生该估计的同一份观测归档。
2. 打开 **桥接导出**，点击 **导入离线算法的估计轨迹 (.tum / .txt)**。
3. 选择 `estimated.tum`。轨迹时间必须严格递增，位置/四元数有限且有效。
4. 系统按最近时间在 20 ms 内做一对一关联，报告已匹配与未匹配帧；完全不匹配会拒绝。
5. 查看工作台的外部轨迹叠加。这个视图不自动 SE(3) 对齐，也不替换参考真值；不同算法世界原点导致整体偏移是可能的，叠加图本身不是 ATE/RPE 分数。

切勿把算法输出从数据集中心的 TUM 输入框导入：那个入口会把轨迹声明成参考。若归档内容或 hash 变了，重新选择并重新运行，旧结果不得关联至已改变的输入。

### 8.6 FMCW-LIO：真实 ROS1 整段离线回放

它不在同步 NDJSON 路径中运行；选择它后会显示 **离线 ROS · 本地运行后导入** 和 **查看离线运行与导入**。需要 ROS1 Noetic/catkin、PCL、Eigen、TBB/OpenMP 及官方 Livox 消息定义。已有构建脚本关闭可选 Free-Init/Ceres，回放使用初始化方法 2 和静止前缀。短时间连续驾驶数据即使能被 DICP 配准，也未必满足 FMCW-LIO 初始化条件。

在已经 source 并构建好原版工作空间的终端：

```bash
python3 integrations/run_fmcw_lio.py --input recording.fmcw4d.json \
  --output-dir outputs/fmcw_lio \
  --upstream-dir /odometry/src/FMCW-LIO \
  --reserve-tail
```

`--reserve-tail` 只省略没有后续真实 IMU 支持的尾部扫描，并记录省略情况；不使用时覆盖不足即报错。`--prepare-only` 只准备 wire bundle，状态明确是 `prepared_not_run`，该状态不表示已完成里程计运行。不得编造 IMU 或用参考位姿补初始化。

**与发布 CI 同构的原生示例**适用于有 Docker 的 Linux/WSL 开发环境。先将下列固定上游检出到当前目录；已有目录应直接核对版本，不重复覆盖：

```bash
git clone https://github.com/IMRL/FMCW-LIO.git upstream
git -C upstream checkout 5c21d1bef29a63946c2ef556dc0882fb7868c57e
git clone https://github.com/Livox-SDK/livox_ros_driver.git livox
git -C livox checkout 3d240d5666129e1a3052e78ee8487a04b08fdda3

build/p1/fmcw_dataset --trajectory-csv cpp_core/cli/imu_start.csv \
  --scene street --frames 200 --rate 10 --columns 180 --threads 1 \
  --level 0 --out native-data
python3 research/fmcw_lio.py native-data runs/true --reserve-tail
cp -r runs/true runs/false
```

如果使用 Release，则把生成器路径换为 `./bin/fmcw_dataset`。`runs/true`、`runs/false` 共享同一观测，脚本分别启用/禁用上游 Doppler 项：

```bash
image=osrf/ros@sha256:7dbfb9576d8e6d226c31e06129a82aaab8702695f38eca2116918cb9b9308797
docker pull "$image"
docker run --rm --network none \
  -v "$PWD/research:/code/research:ro" \
  -v "$PWD/scripts:/code/scripts:ro" \
  -v "$PWD/livox:/livox:ro" \
  -v "$PWD/upstream:/upstream:ro" \
  -v "$PWD/runs:/runs" \
  "$image" bash /code/scripts/build_lio.sh
```

容器内实际编译原版节点、生成/核验 ROS bag、等待订阅、隔离 ROS master、运行并输出身体轨迹。在宿主 Python 环境后处理：

```bash
python3 integrations/run_fmcw_lio.py --postprocess-only \
  --estimated-tum runs/true/results/estimated.tum \
  --input native-data --output-dir outputs/fmcw-lio
```

结果目录包括光心 `estimated.tum`、`map.ply`、`run.json`。`runs/true/results/estimated.tum` 是原版 IMU/body 位姿；统一输出通过名义 `T_body_lidar` 转成光心位姿。后处理仅读 `config.json`、`obs.csv` 与估计 TUM，不读真值文件。初始化未覆盖帧明确跳过，时间按扫描末时刻匹配；输入 TUM 必须已像 `replay_lio.sh` 那样恢复原时间原点。非零名义时间偏差在当前适配中不被静默猜测，按报错处理。

### 8.7 为自己的算法注册适配器

1. 将可运行的 NDJSON 适配器放在 `--exec-dir` 允许目录内，先在终端验证它。
2. 在 **算法中心 → 注册自定义算法插件** 填 **算法名称、短名称、运行后端、NDJSON 适配器命令、工作目录、使用 Doppler / 使用 IMU、超参数 JSON**。
3. 后端可选 **Python 本地进程、C++ 本地可执行程序、ROS / Docker（需要用户提供 NDJSON 包装器）**。选后端本身不会自动编译或生成包装器。
4. 命令示例 `python3 bridge/my_adapter.py`，工作目录默认 `.`。不能使用 `|`、`;`、`&&`、重定向串；桥接按 argv 且 `shell=False` 启动。
5. 点 **保存并注册**，有桥接连接时可点卡片 **推送注册**。再点 **选中并打开数据集运行**，使用完整归档运行。

自定义插件默认 `usesDoppler=true`、`usesImu=false`、参数 `{}`；按实际输入需求声明，不得为了绕过校验而取消必需字段。算法名称与 NDJSON 命令必填，超参数必须是有效 JSON 对象。短名称可留空，届时使用算法名称的前 14 个字符。随软件提供的上游接入为 Doppler-ICP、Dynamic-ICP 与离线 FMCW-LIO。自定义条目应使用操作者提供的可执行适配器。

**NDJSON 协议 v2**：stdin/stdout 每行一个 JSON，每次回复 flush；日志写 stderr。

```json
{"cmd":"init","protocolVersion":2,"calibration":{},"parameters":{}}
```

这是结构示意，`calibration` 必须填写实际名义外参、扫描周期、重力、时间偏差和 Doppler 符号。成功回复 `{"ok":true}`。帧消息包含 `cmd:"frame"`、`frameIndex`、`timestamp`、`dt`、固定标定、`pointFields`、`points` 和完整 `imuSamples`。首帧 `dt=0`，之后使用实际帧间时间。

```text
x, y, z, intensity, doppler, ring, timestampNs,
rangeStd, dopplerStd, timestamp, timeOffset, range, sensorId
```

这就是点数组列顺序；缺失不确定度为 null，纳秒为十进制字符串。IMU 是 `{timestamp,timestampNs,accel:{x,y,z},gyro:{x,y,z},sensorId}`。帧回复必须有实际估计的光心位姿：

```json
{"ok":true,"pose":{"position":{"x":0,"y":0,"z":0},"quaternion":{"x":0,"y":0,"z":0,"w":1}},"inlierRatio":0.9}
```

上述单位位姿只展示格式，不是失败时可以返回的假结果。`velocityBody` 和 `inlierRatio` 可选；位姿有限值、单位四元数和比率范围会检查。失败返回 `{"ok":false,"error":"具体原因"}`。产文件的 worker 收到 `shutdown` 后应先写完图与清单，再回复 `{"ok":true}`。地图和协方差不通过当前轨迹协议传回浏览器。

<figure class="screenshot"><button type="button" aria-label="放大：Doppler-ICP 桥接界面：完整数据集、实际命令、每次运行的 JSON 参数、本地文件输出与轨迹导入。未连接服务时运行按钮禁用。"><img src="images/bridge-runner.jpg" alt="Doppler-ICP 桥接界面：完整数据集、实际命令、每次运行的 JSON 参数、本地文件输出与轨迹导入。未连接服务时运行按钮禁用。" loading="lazy" width="1363" height="936"></button><figcaption>Doppler-ICP 桥接界面：完整数据集、实际命令、每次运行的 JSON 参数、本地文件输出与轨迹导入。未连接服务时运行按钮禁用。 </figcaption></figure>

[S01]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx
[S02]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RELEASE-v1.0.0.md
[S03]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_release.py
[S04]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/scripts/package_preview.py
[S05]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/CMakeLists.txt
[S06]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/package.json
[S07]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bun.lock
[S08]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/PlayModeHud.tsx
[S09]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1196-L1410
[S10]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/Viewport3D.tsx
[S11]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/routePlanner.ts
[S12]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L910-L1077
[S13]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/challenges.ts
[S14]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/world.ts
[S15]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/carriers.ts
[S16]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/LeftConfigPanel.tsx
[S17]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/backends.ts
[S18]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DatasetCenterView.tsx
[S19]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/algorithm-integration.md
[S20]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/ExportAndAdapterView.tsx
[S22]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/DrivingHudOverlay.tsx
[S23]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1078-L1193
[S24]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/datasets.md
[S25]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/App.tsx#L1889-L2045
[S26]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/dataset.ts
[S27]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/README.md
[S28]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/requirements.txt
[S29]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/backends.py
[S30]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/bridge/bridge_server.py
[S31]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/.github/workflows/release-v1.yml
[S32]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/integrations/run_fmcw_lio.py
[S33]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/AlgorithmHubView.tsx
[S34]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/cli/dataset.cpp
[S35]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/RESEARCH_KIT.md
[S36]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/StudioTools.tsx
[S37]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/components/MotionCapturePanel.tsx
[S38]: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/src/core/motionComparison.ts
