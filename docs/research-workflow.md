# FMCW-Sim 网页科研工作台上手指南

[English overview](../README.md) · [数据格式](datasets.md) · [算法接入](algorithm-integration.md)

## 直接试用新增模型

网页顶部可切换场景与载体；科研工作台在左侧提供同类配置。可在场景菜单选择 P02 地下停车场、Bistro 街区或都市交通走廊。用 [场景模型说明](../asset_packs/README.md) 中的链接可进入对应场景。首次验证建议跟随[三个仿真实验](FIRST_EXPERIMENTS.zh-CN.md)完成一段短序列。

## 查看原有街景

![在 Chromium 中运行的 Bistro 街区和车载雷达](media/screenshots/bistro-drive.jpg)

默认场景为 [Amazon Lumberyard Bistro 外景](../public/assets/bistro/ATTRIBUTION.md) 的网页衍生版本，按 CC BY 4.0 授权。场景包含 970,977 个三角面，首次加载约 56 MiB。可视表面、激光射线求交和车辆接触使用同一份网格。街区来自美术建模，点云由仿真生成，表面反射率采用近似值。

按 W/A/S/D 驾驶，按空格制动，按 C 切换视角。小地图显示周围的街道轮廓。加载失败时可以重试，或点“打开轻量城市场景”。浏览器无法创建 WebGL 上下文时使用软件绘制，画面和帧率会有差异。这里的两张截图均来自软件渲染测试环境，帧率不能代表独立显卡表现。

## 启动

[在线版](https://hsief.github.io/FMCW-simulator/)可直接使用。离线运行与外部桥接属于不同入口。从[正式发行](RELEASE-v1.0.0.md)下载网页 ZIP 后，解压整个目录并安装 Python 3.11 或更高版本，再在 Windows 双击 `start.cmd`，在 Linux 或 macOS 运行 `python3 start.py`。按照启动器打印的本地地址访问；若需直接进入科研模式，在实际地址后添加 `?mode=research`。打包版包含网页与内置算法。开发和外部桥接需要源码。

使用源码时建议 Node.js 22.12 或更新版本。在新目录运行以下命令，避免覆盖已有工作。

```bash
git clone --single-branch --branch main https://github.com/Hsief/FMCW-simulator.git FMCW-preview
cd FMCW-preview
bun install --frozen-lockfile
bun run dev
```

源码复现使用仓库提交的 Bun 锁定依赖。要自行生成预览包，先运行 `npm run build`，再执行 `python3 scripts/package_preview.py FMCW-Sim-preview.zip`。打包使用相对路径构建。

## 录一段再重放

![科研工作台视图，软件渲染回退模式](media/screenshots/bistro-research.jpg)

1. 点击顶部“科研”，在工作台选择场景、载体和雷达。点击“录制序列”，采集后点击“停止录制”。
2. 在“数据集”查看已完整保存的帧数。刷新后点击“打开 / 恢复”。记录按批次写入浏览器 IndexedDB，意外关闭时只能恢复已经写入的批次。长录制仍占用内存。
3. 点击“下载完整序列”，在浏览器下载记录里确认文件保存成功。`.fmcw4d.json` 保存各帧点云、IMU、可用的参考与估计位姿、逐点标签和标定等。`.fmcwproj.json` 保存项目配置。
4. 在“数据集”重新导入完整序列，核对帧数、点数和 SHA-256，再点“观测序列回放”和“运行仿真”。无参考轨迹的输入仍能回放，界面会禁用参考轨迹导出，无法计算的误差显示为 N/A。

**跨设备或换网址前先下载。** 浏览器按站点和用户配置隔离数据。`localhost`、`127.0.0.1`、不同端口和 GitHub Pages 各自有独立存储。清除站点数据也会删除本地副本。

## 做一次可复核的对比

在“实验评估”选择“同场景多算法锁定数据公平对比”，先用 15 帧检查流程，再按需要增加帧数。设定随机种子和对齐方式，运行后导出 CSV 或轨迹 SVG。

- 该模板按当前配置生成一份观测，各算法共享首帧真值位姿作为初值。后续输入为点云、IMU、时间与标定。该入口与已录制数据的回放入口相互独立。
- 同输入对比应核对 CSV 的 `data_hash`、`frames` 和 `alignment_mode`。若模板改变了场景或传感器，哈希可以不同。表格和轨迹图使用一致的对齐方式，XY 轴等比显示。
- 走过的距离不足 10 m 或 50 m 时，相应 RPE 为 N/A，可通过 `rpe_10m_pairs` 和 `rpe_50m_pairs` 检查有效样本数。动态 F1 按有效标签和预测掩码汇总 TP、FP 和 FN 计算。失败项请查看 `status` 和 `error`。
- 默认街区主要用于检查静态几何。评估动态剔除时请选择包含运动物体的场景，并核对动态正样本数量。15 帧的运行仅用于检查流程。

## 接入自己的算法

将下载的序列放到仓库根目录并命名为 `recording.fmcw4d.json`，先用 Python 示例检查输入输出。

```bash
python3 bridge/run_dataset.py --input recording.fmcw4d.json --output outputs/reference.tum
```

可在“桥接导出”将 TUM 作为**外部估计轨迹**导入。示例固定姿态，只根据多普勒估计平移。自有 C++ 或 Python 算法可按[协议](algorithm-integration.md)封装，使用离线回放或本地 HTTP 桥接。DICP、Dynamic-ICP 和 FMCW-LIO 的现有回放方式见[算法接入说明](../integrations/README.md)。FMCW-LIO 使用其中的离线 ROS 1 流程，不从网页自动启动。

## 验证

```bash
npm run typecheck
npm test
npm run assets:verify
python3 bridge/test_bridge.py
npm run validate:external
npm run validate:research
npm run build
npm run build:pages
```

解析验证使用已知平面和恒定运动，核对逐射线距离与多普勒。实测设备的噪声、强度、材质和多径仍需单独验证。

浏览器测试需要 Playwright。以下命令在 bash 中运行，保留第一个终端的预览服务。

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run build:pages
VITE_BASE_PATH=/FMCW-simulator/ npm run preview -- --port 4173 --host 127.0.0.1
```

第二个终端在仓库根目录运行 `npm run validate:browser`。测试主动关闭 WebGL，覆盖街景加载、录制、刷新恢复、下载和重新导入、回放、同输入批量对比、无真值保护及街景加载失败恢复。也可设置 `FMCW_PREVIEW_URL=http://127.0.0.1:3000/` 检查已启动的预览包。
