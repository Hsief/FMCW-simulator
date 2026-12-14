# 传感器与扫描设计

<figure class="screenshot"><button type="button" aria-label="放大：传感器设计器：上半部分设计扫描几何与采样时序，下半部分是独立的单回波信号实验。预览颜色表示时间，不是 Doppler。"><img src="images/sensor-designer.jpg" alt="传感器设计器：上半部分设计扫描几何与采样时序，下半部分是独立的单回波信号实验。预览颜色表示时间，不是 Doppler。" loading="lazy" width="1363" height="936"></button><figcaption>传感器设计器：上半部分设计扫描几何与采样时序，下半部分是独立的单回波信号实验。预览颜色表示时间，不是 Doppler。 </figcaption></figure>
## 3. LiDAR 传感器设计器

### 3.1 标准操作顺序和默认传感器

点击顶部「传感器设计」，左侧先选「LiDAR Preset Selector」，再检查「Scan Mechanism Selector」和模态按钮。默认的通用主传感器是 FMCW、360° 机械旋转、16 通道 × 120 水平采样、10 Hz，垂直范围 −16° 至 +14°，量程 0.6–120 m。它不是启动即自动套用某个商业品牌预设。

右侧显示单帧射线数、点率、覆盖率、帧周期；再下方是角度图、射线锥和单回波 FFT。修改几何后先看光束是否朝向预期区域，再点击「应用并返回三维仿真」，观察场景里实际命中的点。发射射线数与收到的点数不同：射线可能无命中、被 dropout/掠射损失删除；dual return 也可能产生第二个回波。

| 顶部按钮 | 输入/输出 | 使用说明 |
|---|---|---|
| 导入 JSON | `.json` 传感器配置 | 接受 `fmcw-sim-sensor-profile/v1` 包装或直接 LiDAR 配置对象；缺省字段沿用当前配置。 |
| 导出配置 | `fmcw_sim_sensor_<preset或机制>.json` | 保存当前 LiDAR 配置及导出时间；不包含场景、轨迹、IMU、扫描历史。 |
| 复制分享链接 | 当前应用配置 URL | 用于分享场景/传感器等可编码配置；不等于上传导入资产、数据集或录制历史。 |
| 应用并返回三维仿真 | 当前共享配置 | 切回工作台并重置，生成新的 F0。 |

### 3.2 全部 14 个预设

下表按“从全新默认配置应用该预设”列出几何设置。预设是补丁合并，并不把所有噪声、量化和其他参数重置；如果之前修改过，它们可能保留。再次选「自定义」也不是恢复出厂设置。商业名称带“风格/近似模型”的条目是此模拟器的参数化近似，不能作为厂商实际硬件规格或固件扫描表使用。

| 预设 ID / 名称 | 模态 / 机制 | 水平 FOV；垂直 FOV（°） | 通道×水平采样 | Hz | 最大量程 m |
|---|---|---|---|---|---|
| `aeva_fmcw_style` · Aeva 风格 4D FMCW（近似模型） | FMCW / 双向光栅 | 120；−15 至 15 | 24×140 | 10 | 200 |
| `solid_state_fmcw` · 固态 4D FMCW（MEMS 李萨如） | FMCW / MEMS | 110；−16 至 16 | 20×120 | 10 | 160 |
| `long_range_fmcw` · 远距高速 4D FMCW | FMCW / ROI 加密 | 90；−12 至 10 | 24×150 | 10 | 260 |
| `mech_360_16` · 360° 16 线 | ToF / 机械 | 360；−15 至 15 | 16×160 | 10 | 100 |
| `mech_360_32` · 360° 32 线 | ToF / 机械 | 360；−25 至 15 | 32×180 | 10 | 120 |
| `mech_360_64` · 360° 64 线 | ToF / 机械 | 360；−24.5 至 2 | 64×180 | 10 | 140 |
| `mech_360_128` · 360° 128 线 | ToF / 机械 | 360；−22.5 至 22.5 | 128×128 | 10 | 160 |
| `ouster_style` · Ouster OS1 风格（近似模型） | ToF / 机械，同列同时点火 | 360；−22.5 至 22.5 | 32×160 | 10 | 120 |
| `hesai_style` · Hesai 非均匀通道（近似模型） | ToF / 机械，交错点火、非均匀垂直表 | 360；−25 至 15 | 32×160 | 10 | 180 |
| `livox_avia_style` · Livox Avia 花瓣（近似模型） | ToF / Risley | 70.4；−38.6 至 38.6 | 18×140 | 10 | 190 |
| `livox_mid360_style` · Livox MID-360（近似模型） | ToF / Risley | 360；−7 至 52 | 16×150 | 10 | 70 |
| `uav_mapping` · 无人机测绘 | FMCW / Palmer | 90；−55 至 5 | 16×120 | 15 | 150 |
| `indoor_robot` · 室内移动机器人 | FMCW / 机械 | 360；−18 至 18 | 16×120 | 15 | 45 |
| `custom` · 自定义传感器配置 | 设置 FMCW，其他几何沿用当前值 | 全新基底为 360；−16 至 14 | 基底 16×120 | 基底 10 | 基底 120 |

选完预设仍可用 `FMCW (4D Doppler)` 或 `ToF (Zero Doppler)` 按钮改变模态。该按钮只更新 `modality`，不会自动改成另一套扫描结构、噪声或整个厂商模型。ToF 的 `doppler=0` 是格式占位，物理上没有该测速量。

### 3.3 几何和采样参数：逐项说明

| 界面名 | 代码字段 | 单位；默认 | 界面范围/步长 | 作用与使用建议 |
|---|---|---|---|---|
| H-FOV (°) | `horizontalFovDeg` | °；360 | 10–360 | 水平角覆盖。设计器硬限制在此范围。固定点数下缩窄视场通常增加前方角密度，代价是侧后方不可见。 |
| Frame Rate (Hz) | `scanRateHz` | Hz；10 | 1–40 | 扫描周期 `T=1/f`。设计器硬限制 1–40；提高帧率减少一帧内的时间跨度，但增加每秒射线预算。 |
| V-FOV Min (°) | `verticalFovMinDeg` | °；−16 | −80–40 | 垂直下界。输入 0 当前会回退为 −15；要精确设置 0 可用 JSON。应保持下界小于上界。 |
| V-FOV Max (°) | `verticalFovMaxDeg` | °；14 | −40–80 | 垂直上界。输入 0 当前会回退为 15。不应将界面 min/max 当作完整导入校验。 |
| Channels / Rings | `rings` | 个；16 | 1–128，整数 | 通道/行数量；某些连续轨迹机制用它控制形状频率和总采样预算，不一定代表真实硬件独立激光器数量。 |
| Azimuth Samples | `azimuthSamples` | 个；120 | 16–512，整数 | 角度表水平采样数；通常总射线为两者乘积。导入高密配置时引擎允许 8–2048。 |
| Firing Order | `firingOrder` | 枚举；缺省 sequential | Sequential / Simultaneous / Interleaved / Dual-Block | 顺序、同列同时、偶数通道后奇数通道、两块并行。只对使用该列内时序的机制起作用。 |
| Multi-Return | `multiReturnMode` | 枚举；缺省 strongest | Strongest / Last Return / Dual Return | 本版有近端命中和特定植被/玻璃的第二回波。`last` 与 `strongest` 当前没有独立选回波分支，不能据这两种名称宣称严格实现最强/最远峰检测。 |
| Beam Div. (mrad) | `beamDivergenceMrad` | mrad；默认字段未设置 | 0–10；0.1 | 增加角向散布和随距离/入射角增加的测距展宽。**新基底界面显示回退 1.0，但物理引擎未设置时按 0 处理**；要明确启用，请实际输入并保存一个数值。 |
| Range Quant. (m) | `rangeQuantizationM` | m；缺省 0 | 0–0.5；0.005 | 将正常测距回波按该间隔四舍五入；0 关闭。处理器只强制非负，未硬限制上限。 |

帧预算通常为 `rings × azimuthSamples`，自定义表则为有效表行数。点率 = 单帧射线数 × 帧率。浏览器交互目标为 120,000 rays/s，超出会显示提示，但不会自动减少射线数量；例如 128×128×10 = 163,840 rays/s 会超出目标。该提示不是硬件物理上限。算法内部为了注册速度可以采样点，显示射线也可能抽样，这与传感器是否保留所有发射射线是不同层次。

### 3.4 全部 11 种扫描机制

| 机制 / `scanMechanism` | 角度与时间行为 | 实验用途 |
|---|---|---|
| 机械旋转多线 `mechanical_spinning` | 水平逐列扫描，垂直均匀或非均匀通道表；使用列内点火顺序和通道间隔。 | 比较通道数、垂直表及运动畸变；360° 端点不重复发射。 |
| 单向光栅 `raster` | 每行同方向扫，行内有效扫描占 88%，12% 用作飞回时间。 | 与双向光栅保持总射线数相同，比较时间排布而非声称它自动少 12% 点。 |
| 双向往复光栅 `bidirectional_raster` | 奇偶行反向蛇形扫，无该 12% 飞回。 | 看相邻行在运动场景中的畸变方向。 |
| MEMS 李萨如 `mems_lissajous` | 双轴正弦轨迹，固定关系的频率和逐帧相位变化。 | 从单帧到多帧观察角度空洞填充。界面没有任意调两个振镜频率的控件。 |
| Risley 花瓣 `risley_prism` | 两个反向旋转项和逐帧相位；宽视场有近全周分支。 | 研究非重复累积覆盖，不把某张花瓣图视为实际商业固件波形。 |
| 摆镜 `oscillating_mirror` | 余弦角度往复，边缘角速度较小、点较密。 | 在相同点预算下观察中心/边缘角密度变化。 |
| 多面体镜 `rotating_polygon` | 固定四面分段扫描，面切换含小垂直偏移。 | 观察分段时序；四面数和偏移不是当前 GUI 可调项。 |
| 圆锥/Palmer `conical_palmer` | 圆锥/椭圆方向轨迹及径向调制，逐帧相位变化。 | 配合向下的垂直视场检查无人机地面覆盖。 |
| 面阵 Flash `flash_array` | 二维角栅格，同帧所有 `timeOffset=0`。 | 用作无帧内卷帘偏移的几何采样基线；不是宣称所有 FMCW 硬件支持这种面阵架构。 |
| ROI 加密 `adaptive_roi` | 角度 CDF 非均匀变换，把同一预算集中到配置中心。 | 比较小区域命中密度。它不运行目标检测器，也不根据场景自动追踪目标；ROI 参数需 JSON 调整。 |
| 自定义 `custom_schedule` | 逐行指定方位、俯仰、帧内时间占比和可选通道。 | 复现实验采样表。同一表逐帧重复，名称中的非重复属性不意味着自动生成新表。 |

工程中的旧 `scanPattern` 只有三项：机械、固态前向、非重复花瓣；当 `scanMechanism` 已显式设置时，后者优先。因此选择预设后再去旧「多传感器」页改「扫描模式」，图样可能不变。需要完整切换机制时使用本页「Scan Mechanism Selector」。

### 3.5 预览、覆盖率与 A/B 操作

右侧标题明确标注“颜色 = 帧内时间”。平面图横轴是方位角、纵轴是俯仰角；这里的红蓝等颜色不代表物体速度，因为尚未执行真实场景命中。默认累积 3 帧；滑条允许 1–10 帧。点击「动态扫描预览」按约 220 ms 切换预览帧索引，24 帧循环；它只是扫描图样的相位预览，不推进三维载体运动。

点击「同步扫描对比 A/B」，A 使用当前传感器，B 继承相同配置但使用所选 B 机制（默认 Risley）。这样能保持 FOV、预算和其余配置相同，看机制差异。关闭后恢复射线锥展示。

覆盖率把 FOV 划为 **72×24 个角度格**，计算被至少一条射线占据的格子比例；多帧曲线逐次累计。它不是场景表面覆盖率、距离精度、回波命中率或 SLAM 建图完整度。当前覆盖统计至少计算 5 帧：当累积滑条设 1–4 时，图像显示所选累积帧数，但覆盖摘要/曲线仍按 5 帧计算；覆盖统计起始帧固定为 0，也不跟随动画当前帧重算起点。比较时建议把累积数设为 5–10，并在图注报告角度网格和帧数。

### 3.6 自定义 CSV：输入一张可解释的发射表

先把扫描机制切为「自定义扫描轨迹」，编辑器才显示。下面是四条有效射线的最小示例：

```csv
azimuth_deg,elevation_deg,time_frac,channel
-30,-5,0.00,0
-10,0,0.25,1
10,0,0.50,1
30,5,0.75,0
```

`time_frac` 是一帧周期的比例，不是秒；10 Hz 下 0.25 对应 0.025 s。前三列必需，第四列可选。支持逗号、分号或空白分隔，空行和 `#` 注释忽略，首行可以是文字表头。方位解析后限制在 −180° 到 180°，俯仰 −89° 到 89°，时间占比 0–1；通道取非负整数。至少需要 4 条有效射线才允许应用。无效行会被忽略并显示警告数量，应先修好再将配置作为实验依据。

点击「解析并应用自定义轨迹」后，配置的 `presetId` 变成 `custom`、`scanMechanism` 变成 `custom_schedule`。该表在后续帧重复使用。若要研究逐点运动畸变，应保留非零时间跨度和 `enablePerPointTimestamp=true`；否则所有光束会变成同一帧时刻。自定义表的 `time_frac=1` 可落到帧末边界，跨端口比较时应明确这一点。

### 3.7 JSON 配置中可用、当前无独立输入框的 LiDAR 项

先导出当前传感器配置，编辑其 `lidarConfig` 字段，再导入。仅使用当前版本支持的字段。下表的“缺省”表示字段未写入配置时引擎使用的值；它和预设补丁可能不同。

| 字段 | 单位；默认/缺省 | 实际作用与限制 |
|---|---|---|
| `enabled` | 布尔；true | false 时本次 LiDAR 返回空扫描。 |
| `minRange` | m；0.6 | 近距离裁剪，与 `maxRange` 一起限定求交有效距离。 |
| `rangeNoisePerMeter` | m/m；0.0002 | 测距标准差随距离线性增加。 |
| `angleNoiseDeg` | °；0.02 | 发射方位/俯仰的高斯角噪声。 |
| `incidenceAngleDropoutDeg` | °；84 | 掠入射损失基准；引擎按 45–89.5° 限制后结合材质系数，满足条件时以 0.72 概率丢失。 |
| `enablePerPointTimestamp` | 布尔；true | 决定发射表是否保留帧内时间偏移；false 时偏移全为零。时间字段仍会以帧时刻写出。 |
| `nonUniformElevationsDeg` | ° 数组；无 | 覆盖均匀通道角表；长度与通道数不一致时按最近索引重采样，并非插值出精确商业通道表。 |
| `interChannelOffsetUs` | µs；缺省 2 | 对使用此参数的列式机制添加通道点火间隔；机械分支不会让列内偏移超过列周期。 |
| `velocityQuantizationMps` | m/s；缺省 0 | 正常 Doppler 回波的量化间隔；正数时启用，0 关闭。 |
| `fovEdgeRolloff` | 无量纲；缺省 0.15 | 视场边缘强度衰减；输出下限 0.35，接近 360° 时忽略水平边缘项。 |
| `phaseOffsetRad` | rad；缺省 0 | 有相位概念的机制的扫描相位偏移；不同机制使用方式不同。 |
| `roiCenterAzDeg` / `roiCenterElDeg` | °；缺省 0 / −1 | ROI 加密角度中心，非自动检测结果。 |
| `roiHalfWidthDeg` | °；缺省 14 | ROI 半宽，实际至少 4。 |
| `roiBoostFactor` | 无量纲；缺省 2.2 | 密度加密因子，实际限制 1.2–4，保持总射线预算。 |
| `customSchedule` | 对象数组 | 每项是 `azimuthDeg/elevationDeg/timeOffsetFrac/channel?`，与 CSV 对应。 |
| `signalModelSpec` | 对象 | 保存单回波信号模型参数；常规场景点云没有自动用每条射线运行 FFT。 |

JSON 导入会将扫描频率限制为 1–60 Hz，通道限制为 1–128、水平采样限制为 8–2048；它没有对全部可选字段做完整语义验证。设计器输入框范围、导入范围和引擎范围并不完全一致。手工写高密配置后应检查预算与导出值，勿输入非有限数、未知枚举、反向垂直边界或负噪声。

## 5. 单回波 FMCW 信号实验

传感器设计页最下方的标题是「信号级 FMCW 上/下调频拍频与 Radix-2 FFT 频谱（单回波模型）」。该区根据手动输入的一个距离和径向速度合成上/下调频余弦拍频、加入 AWGN、乘 Hann 窗并计算 radix-2 FFT，再从峰值解耦距离和速度。随机种子固定为 2026，便于同条件比较。

它是独立教学/分析区。`Target R` 和 `Radial v` 并没有自动取工作台某辆车或当前激光命中；修改波长、带宽、chirp 时长和 SNR 只更新此区局部 `signalCfg`，**目前不会写回共享 `lidarConfig.signalModelSpec`，也不会进入“导出配置”文件**。关闭后再打开该页面，局部参数重新从当前 LiDAR 配置初始化。即使当前主传感器设为 ToF，该 FMCW 单回波实验仍可计算，不能据此宣称 ToF 获得了 Doppler。

| 界面名 | 局部字段 | 初始值 | 界面范围/步长 | 用法与限制 |
|---|---|---|---|---|
| Target R (m) | `echoRangeM` | 42.5 m | 2–220；0.5 | 增大距离提升距离拍频；处理器只强制最小 2，不硬截上限。 |
| Radial v (m/s) | `echoVelMps` | −11.4 m/s | −40–40；0.5 | 对比上/下拍频差；0 可正常设置。 |
| λ (nm) | `signalCfg.wavelengthNm` | 默认配置 1550 nm | 905–1600 | 改 Doppler 光学频移尺度。 |
| BW (GHz) | `chirpBandwidthGHz` | 1.5 GHz | 0.2–5；0.1 | 增大带宽增大 chirp 斜率，理想距离分辨率 `c/(2B)` 变小。 |
| Chirp T (µs) | `chirpDurationUs` | 20 µs | 5–100；1 | 决定斜率 B/T；与采样率/FFT 点数共同看待。 |
| SNR (dB) | `snrDb` | 22 dB | 0–45 | 控制加性噪声。当前输入 0 会因回退表达式变回 22；不能用界面宣称已运行 0 dB。 |

`adcSampleRateMHz=160` 和 `fftSize=512` 来自配置，但本页无独立输入框；如果需要改变，可先修改 LiDAR profile 并重新进入设计器，使局部实验读取它。引擎把 FFT 尺寸规范到 64–2048 的 2 的幂，采样率至少 10 MHz；不是无限精度频谱。

正常符号 `approaching_negative` 下，程序取 `f_D=−2v_r/λ`，距离项 `f_R=2SR/c`，上下拍频为 `|f_R−f_D|` 与 `|f_R+f_D|`。目前的简单解耦假定 **`f_R > |f_D|`**，且不能忽略 Nyquist 采样限制；超出时估计可能失真。可先固定低速度，改变距离验证峰位，再在安全范围改变速度观察峰差。不得仅根据页面出现 Est. Range/Est. Doppler 数字就判断该实验满足适用条件。

右侧 `Chirp Slope`、`Range Beat f_R`、`Doppler Shift f_D` 是设定值对应的理论量；`Est. Range`、`Est. Doppler` 和 Δ 是 FFT 峰值恢复结果。底部 ΔR、Δv、Nyquist R 是此简化模型显示的推导量，不是全场景传感器实际测量精度承诺。常规点云仍采用观测级噪声模型，没有为每条场景射线合成相干接收信号，也没有完整多路径光学传播。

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

## 扫描配置的核对顺序

1. 先设置调频连续波（FMCW）或飞行时间（ToF）测量体制，再选择扫描机制。比较几何覆盖时固定载体位姿、场景和量程；比较径向速度时仅使用包含 Doppler 字段的记录。
2. 在设计器核对**每帧射线数、扫描频率与视场覆盖**。例如，每帧 1,920 条射线、10 Hz 对应约 19,200 条发射射线每秒。因未命中、遮挡、量程限制或丢点，实际返回点数可低于发射数。
3. 将设置应用到三维仿真。修改后从新帧开始验证；不要将旧序列的显示参数解释为新采集的传感器参数。保存配置并注明单位、视场、帧率和测量体制。
4. 导入自定义扫描表时核对逐行发射时刻和射线方向，先运行一帧预览，再录制完整序列。下面的发射时刻由帧起点与帧内偏移组成；时间同步偏差应另行记录。

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="每秒发射射线数等于每帧射线数乘扫描频率"><msub><mi>R</mi><mi>rays</mi></msub><mo>=</mo><msub><mi>N</mi><mi>rays</mi></msub><msub><mi>f</mi><mi>scan</mi></msub></math></div>

<div class="equation"><math xmlns="http://www.w3.org/1998/Math/MathML" display="block" aria-label="发射时刻等于帧起点加帧内时间偏移"><msub><mi>t</mi><mi>i</mi></msub><mo>=</mo><msub><mi>t</mi><mi>frame</mi></msub><mo>+</mo><msub><mi>Δt</mi><mi>i</mi></msub></math></div>
