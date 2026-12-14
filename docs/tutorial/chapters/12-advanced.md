# 工程、编辑与进阶操作

## 2. 科研工作台布局调整

顶部的左右面板图标控制“配置”和“评估”侧栏。窗口宽度低于 1380 px 时，左栏默认收起；在窄屏上打开一侧会收起另一侧。找不到“场景编辑器”时，先点顶部的左面板图标。

| 区域 | 如何调整 | 允许范围 | 默认值 | 是否保存 |
|---|---|---:|---:|---|
| 左侧配置栏 | 拖动它与中央视口之间的分隔条 | 276–480 px | 312 px | 本浏览器、本网站的本地设置 |
| 右侧评估栏 | 拖动它左侧的分隔条 | 292–500 px | 328 px | 同上 |
| 底部曲线/控制台 | 拖动时间轴上方的横向分隔条 | 132–360 px | 192 px | 同上 |

分隔条可以用 Tab 聚焦，再用方向键每次调整 12 px。左右分隔条用左右键，底部分隔条用上下键；按 Home 或双击分隔条恢复默认。底部折叠按钮只把面板缩成 40 px 的控制条，不会停止仿真。

视口“全屏/Zen”隐藏科研侧栏和底部面板，仍属于网页内布局。它不是浏览器原生全屏，也不会改变扫描计算或自动暂停。再次点击“退出/Exit”恢复。

### 2.1 Alt+K：暂停后在同一帧检查

点击“快速操作”或按 **Alt+K** 打开对话框时，应用会暂停并清除当前按住的驾驶键。关闭对话框后仍保持暂停，需要点击“运行”继续。Esc 或点击对话框外侧可以关闭它。

| 页签 | 可以做什么 | 关键效果 |
|---|---|---|
| 场景与视图 | 切换内置场景；查看“仅三维场景”“多普勒点云”“俯视累积地图”；单步；保存工程；跳到传感器、数据集、批量实验 | 切换图层不推进仿真；切换场景会重置轨迹。录制期间场景与工作区跳转受限 |
| 原生实验 | 把当前帧的名义扫描方向、帧内时间、通道导出为 `rays.csv`，复制相应原生命令 | 只传扫描表；网页几何、轨迹、噪声、外参和历史帧不会自动迁移 |
| 结果对照 | 选择或拖入原生 `report.json` / `summary.json` | 本机解析，文件须不超过 8 MiB，种子须为安全整数；显示失败和缺项而不补造数据 |

“结果对照”中的 `v` 和 `Doppler` 单位为 m/s，含义是 RMSE；`Lag` 是 RPE 的间隔帧数；`Hits` 是结果文件中记录的数量。Doppler 列是输入序列统计，可能在同一序列的不同算法行重复出现。`✕` 表示估计失败，`—` 表示未提供该项。

射线表要求扫描率 1–120 Hz、每表 1–1,048,576 条射线、时刻属于半开区间 `[0,T)`。如果导出提示射线在周期终点，不应将终点行静默删除或提前。改用符合区间的自定义表，或机械旋转预设后重新导出。原生程序重复使用这张单帧表；非重复扫描机制的跨帧相位不会随表自动迁移。

## 3. 编辑自定义对象与动态目标

进入“科研 → 仿真工作台”，暂停运行并退出驾驶。左侧选“场景编辑器”，右侧选“对象属性”。在左侧对象树选择对象比直接点三维画面更可靠，尤其是对象很小或被遮挡时。

### 3.1 放置并修改一个目标

1. 点击“+ 动态车”“+ 行人”或其他添加按钮。
2. 在“自定义与动态对象树”中确认新对象已经被选中。
3. 在右侧“对象属性”填写位置、尺寸、航向和反射率。
4. 如需移动，勾选“动态运动目标”，选择运动方式并设置速度分量。
5. 先单步或短时运行，检查物体是否在可见场景内、是否穿入地面或其他物体，再保存工程和开始正式录制。

快速添加提供建筑、墙体、立柱、动态车、行人、无人机、树木 7 类。放置位置由程序给出，并不落在鼠标点击处。复制对象会在原位置基础上偏移 X +5 m、Y +4 m；删除没有撤销历史。需要保留修改前版本时，先另存工程。

| 对象属性 | 界面输入与单位 | 实际注意事项 |
|---|---|---|
| 世界位置 X/Y/Z | m，输入步长 0.5 | 世界坐标采用 X 前/东、Y 左/北、Z 上。地形中需检查地面高度 |
| 几何尺寸 L/W/H | m，步长 0.1，最小 0.15 | 简单对象会重建相应碰撞描述；不能将该字段视为所有已导入三角网格的可靠缩放工具 |
| 航向 Yaw | °，步长 5 | 右侧面板没有独立 Roll/Pitch 编辑框 |
| 激光反射率 | 标为 0–1；输入控件范围 0.05–1，步长 0.05 | 属于对象返回模型参数，不是从彩色纹理自动标定的实测光谱反射率 |
| 动态运动目标 | 复选框 | 勾选默认切到往返巡逻；取消切到静态。语义“动态”不代表每个点都有非零径向速度 |
| 运动方式 | 匀速直线、往返巡逻、圆周轨道、贝塞尔曲线 | 不同运行后端的轨迹实现范围见下文 |
| v_x / v_y / v_z | m/s，步长 0.5 | 是配置中的目标速度分量；物理驾驶的最终速度由动力学和碰撞求得 |

这些操作针对自定义与动态对象数组。程序化分块中的静态建筑也可能被视口选中，但当前更新/复制/删除处理只遍历自定义对象，不能据此把整个分块世界当作可任意编辑的实体数据库。

### 3.2 运动菜单与运行后端的区别

非物理驾驶的合成轨迹计算具有直线、往返、圆周和贝塞尔状态函数。往返轨迹的瞬时速度随相位变化；圆周运动的半径使用对象的巡逻范围。贝塞尔模式需要对象预先带有至少 3 个路径点，当前“对象属性”没有编辑这些点的界面，仅切换选项不会自动画出一条新的曲线。

物理驾驶中的交通控制以受限力推动对象，并在往返巡逻达到范围时反向；它没有同等实现所有解析圆周/贝塞尔轨迹跟踪。研究目标运动时，应使用导出帧中的实际物体状态核对运动，不能直接把菜单中的目标速度当作求解后的真实速度。

径向多普勒是目标与光心的相对速度沿射线方向的投影：平台移动时，静态建筑通常也有多普勒；移动物体若主要横穿视线，其径向速度可以接近零。用对象标签给全部车辆涂成红色不能表示这种测量。

### 3.3 资产库与外部模型

编辑器的内置资产库有玻璃幕墙摩天楼、办公楼、砖石住宅、轿车、SUV、卡车、可通行立交桥、中空隧道、开放停车楼、阔叶树。点击按钮后会添加并选择对应对象。桥梁、隧道和停车楼使用带通行空间的网格，仍应在自己的场景和尺寸下检查通行和扫描效果。

“导入外部 3D 模型”接受单个 `.glb`、`.gltf` 或 `.obj` 文件。初始位置为 `(24, 8, 0)` m，默认反射率为 0.78，初始为静态对象。导入后会提取三角网格供激光求交和碰撞使用。

优先使用**资源内嵌的 GLB**。当前文件选择器每次读取一个文件，没有模型文件夹/sidecar 批量上传，也没有给 GLTF 外部 `.bin` 与纹理或 OBJ 的 `.mtl` 配套解析入口；带外部相对路径的模型不能保证完整加载。界面也没有通用单位换算、朝向自动校正、材质类别选择或“所有网格统一缩放”控件。请在建模软件中先确认米制尺度、坐标朝向、必要资源已经打包，再导入。导入失败信息在底部“控制台”中查看。

当前旧版 `docs/world-editor.md` 提到材质类别和缩放配置，不能据此寻找实际不存在的面板选项；操作以本手册所列当前界面为准。

### 6.2 对象属性 Inspector

在左侧对象树选中自定义/可编辑对象，或在非驾驶的三维视口点击对象，再打开右侧「对象属性」。属性头显示名称、ID、kind，复制/删除图标与场景编辑器作用相同。默认数值取决于选中的对象，不能将下面某辆车的属性视为全局默认。

| 界面名称 | 字段 | 单位 / 范围 / 步长 | 操作影响 |
|---|---|---|---|
| 世界位置 (m)，Position X/Y/Z | `position.x/y/z` | m；无界面边界；0.5 | 设置对象基础世界位置；运动对象当前时刻的位置还叠加运动规律。 |
| 几何尺寸 L/W/H | `dimensions.x/y/z` | m；每项至少 0.15；0.1 | 改尺寸并重建对象碰撞体；L/W/H 对应本地 x/y/z。 |
| 航向角 Yaw (°) | `rotationEuler.z` | GUI °、存储 rad；步长 5 | 基础朝向，GUI 显示四舍五入的整数度；运动规律可能按行进方向重新决定当前 yaw。 |
| 激光反射率 (0–1) | `reflectivity` | 无量纲；输入框 0.05–1；0.05 | 参与 LiDAR 物理反射强度；不是 RGB 贴图亮度。 |
| 动态运动目标（产生多普勒频移） | `isDynamic` | 布尔 | 开启会把 motionPattern 设 `ping_pong`，关闭设 `static`；开关不会自动给零速度对象指定非零速度。 |
| 运动模式 | `motionPattern` | 匀速直线/往返巡逻/圆周轨道/贝塞尔曲线 | 决定如何由基础位置、速度、patrolRange、waypoints 生成对象状态。 |
| v_x/v_y/v_z (m/s) | `velocity.x/y/z` | m/s；无界面边界；0.5 | 速度设定在世界坐标轴下；不同运动模式使用其方向或模长。 |
| 复制对象 | — | — | 建新 ID、名称加“副本”，位置偏移 +5 m X、+4 m Y；随后可独立编辑。 |
| 删除对象 | — | — | 从自定义对象集合移除该对象。 |

四种动态规律应这样理解：匀速直线分支达到 `patrolRange`（有效值不足时使用默认 220 m）后按取模返回，不是无限不回头的单向行驶；往返巡逻使用正弦位移，因此转向端速度降到零，输入速度模长是运动速度幅度而非全过程恒定速度；圆周轨道使用 `patrolRange` 为半径，水平速度模长最低按 1 m/s；贝塞尔模式需要对象至少 3 个 waypoints，缺少控制点时回退到直线运动。Inspector 没有 waypoint 控制点或 patrolRange 输入框，不能只切成贝塞尔就得到手绘曲线。

GUI 更新回写自定义对象集合；程序化流式静态世界中的物体即使可点选，也不是通用可保存编辑对象。要修改其几何，应创建/导入自己的对象或调整场景生成参数。

## 4. 同帧视图检查与截图

要比较显示方式，先暂停。Alt+K 中的“仅三维场景”“多普勒点云”“俯视累积地图”只改图层与镜头，不触发新的扫描。

| 视口控件 | 作用 | 如何解释 |
|---|---|---|
| PBR / X-Ray / Wire / Off | 实体、半透明、线框、隐藏环境 | 隐藏渲染网格不等于删除几何；扫描仍使用场景 |
| Doppler / 高度 Z / 距离 R / 强度 I / 时间 Δt / 残差 | 切换点颜色所表示的量 | 只有 Doppler 颜色代表带符号径向速度；残差依赖当前算法结果 |
| 点云 / 地图 / 射线 / 多普勒 | 显示对应图层 | 地图是积累结果；单帧点云是当前帧观测 |
| Phys | 碰撞体调试线框 | 用于检查物理代理与可见结构，不是额外一次测量 |
| 3-View | 主三维视图与辅助点云/地图分屏 | 辅助视图使用当前帧及当前累计结果 |
| 测距 / Dist | 在可拾取几何或当前扫描上点 A、B，显示三维距离和分量 | 这是交互式几何拾取，不是导出点云的精密统计工具 |
| PNG | 下载当前 WebGL 画布 | 不包含 DOM 工具栏、速度 HUD、色条或其他面板 |

测距需要退出驾驶；驾驶状态下普通对象拾取和测距点击不执行。选满两个点后再点会开始新的一组，关闭测距会清空选择。若只是拖动镜头，不应将拖动当作取点操作。

截图若需要保留“平台确实在动”的速度、时间和颜色图例，应使用浏览器/系统整页截图。当前 PNG 按钮只渲染并导出 WebGL canvas，分辨率由画布实际尺寸和像素比决定；并不存在独立的任意分辨率导出设置。

无 WebGL 2 的浏览器会进入软件显示回退，仍可显示已有姿态与扫描，但工具布局和可用交互不同；不能保证 WebGL 专属测距/PNG 按钮存在。软件视图提供缩放、跟随载体、部分场景的俯视/透视切换和点云显示开关。

## 5. 区分运行、历史回看与运动重放

### 5.1 科研时间轴

底部“运行/暂停”和顶部相同按钮控制仿真调度。“单步”推进一帧。“重置”重新建立序列与求解器。拖动帧滑块会暂停，并选中内存中已有的一帧，供当前扫描、姿态和该帧结果查看。

**拖回旧帧不是把仿真回滚到旧帧。** 再次运行或单步会从当前计算状态继续生成后续帧；不会在历史帧上重放一次物理求解。总轨迹、累计地图和底部曲线也没有随滑块完整回滚。需要从头重新评估时，应重置或从数据集入口重新启动序列回放。

物理驾驶的工作台历史最多保留最近约 361 帧；正式录制有独立的序列收集流程。底部时间轴不是长期录制数据库。控制台显示最近 60 条日志，按钮上的数量可能大于可见行数。

| 控件/显示 | 当前含义 |
|---|---|
| 0.25× / 0.5× / 1× / 2× / 4× / 8× | 改变请求调度间隔；不修改扫描率定义的仿真时间或雷达物理速度 |
| 帧号 `F i/N` | 当前内存历史的索引；驾驶历史滚动后不应据它推定完整序列从零开始 |
| ATE 曲线 | 只有所有参与帧都具有可用参考时才显示该序列；否则 N/A |
| Doppler 残差、最小特征值、求解耗时 | 对已经计算的帧序列作图；滑块选中某帧不等于重算这些曲线 |

显示倍速是目标值，实际墙钟播放速度会受逐帧计算和渲染限制。调度不会堆积过期 tick 补跑爆发扫描，最小请求间隔及软件回退让步时间也会限制实际倍速。

### 5.2 三种“回放”不能互换

| 类型 | 入口 | 数据来源 | 是否新计算扫描/物理 |
|---|---|---|---|
| 工作台历史回看 | 拖底部帧滑块 | 本次运行保存在内存中的历史帧 | 只选择旧帧；不回滚状态 |
| 数据集观测回放 | 数据集中心启动模式 A | 已导入/已录制的完整序列 | 以已有观测为输入推进算法；详见数据集章节 |
| 专用运动重放 | `capture=motion` 页的 `Replay captured motion` | 该页面刚刚捕获的物理帧 | 重放已捕获的位姿与点云，不生成插值姿态或新的物理运行 |

## 6. 双雷达实时小窗

驾驶界面点击“双雷达 / Dual”；科研工作台顶部点击双栏图标。A 使用当前主雷达，B 从小窗下拉框选择。进入物理驾驶并运行至少一帧后，B 才会执行第二套真实扫描。暂停时切换 B 预设后，需要继续一步/运行才能得到新 B 点云。

| B 下拉菜单名称 | 当前预设 ID | 当前预设实际类型 |
|---|---|---|
| ToF 32线（无多普勒） | `mech_360_32` | ToF |
| 双棱镜非重复扫描（Risley） | `livox_avia_style` | ToF |
| 固态 4D FMCW 雷达 | `solid_state_fmcw` | FMCW，MEMS 李萨如 |
| 128线高密机械旋转 | `mech_360_128` | ToF |
| 远距 MEMS FMCW | `aeva_fmcw_style` | FMCW；当前预设实现是双向光栅，菜单中的 MEMS 名称不准确 |

当前 B 菜单对 Risley 和 128 线选项的 value 编码与其实际 ToF 类型不一致，选中后可能出现选择框显示不稳定。应以面板的 ToF/FMCW 标记和导出配置为准，不根据名称补出多普勒通道。

小窗是激光坐标的俯视投影：X 前方朝上，Y 左方朝屏幕左侧；距离环标注 20、45、75 m，显示尺度约 85 m。超出画布的点不会绘制，但 `PTS/F` 仍显示整个扫描数组的数量。

| 小窗统计 | 字段含义 |
|---|---|
| PTS/F | 当前实际点数组长度；不是计划发射的射线数 |
| RATE | `通道数 × 每通道采样数 × 扫描率` 的名义值；不是测量到的成功回波吞吐率，也不是 CPU 性能结果 |
| DOPPLER | 用于目视比较的粗略量；ToF 显示 N/A 或 NONE。正式速度统计应使用导出点数据 |

**小窗的色表不同于主视口。** 它的 FMCW 渐变按约 ±12 m/s 映射；ToF 使用随距离变化的青绿颜色。主视口和专用同帧捕获页则采用固定 ±6 m/s 的带符号色标，ToF 为中性灰。不应将双雷达小窗的 ToF 颜色误读成多普勒速度。

这个对照共享当前物理帧状态，但仍是两次独立扫描，扫描图案、采样数量与噪声抽样不同。B 只在物理驾驶分支更新；普通解析合成运行、导入数据回放或历史拖动不能保证 B 跟着更新。它也不自动保存 B 的完整时序档案。要比较算法，应使用锁定观测的实验流程；要做五种扫描的固定同帧图，应使用下一节。

## 8. 性能信息、资源来源与帮助

### 8.1 性能面板字段定义

驾驶界面点击右上角 FPS/PERF，可展开“实时性能与真实资产状态”。

| 项目 | 当前显示来源 | 不应推断为 |
|---|---|---|
| RENDER FPS | 渲染器测得的画面刷新统计 | LiDAR 每秒成功完成的扫描数 |
| PHYSICS (CCD) 120 Hz | 物理求解固定步长的标称频率 | 运行时已在墙钟速度下达到 120 次/s |
| LIDAR SCAN、SLAM SOLVER | 配置扫描率以及最近一次计算耗时 | 长时间基准测试结果或持续吞吐率保证 |
| Worker / BVH | 分析工作线程状态、网格缓存数量 | 所有射线计算均在 GPU 或 Worker 中运行 |
| WEBGPU COMPUTE Ready (Reserved) | 浏览器能力检测与保留状态 | 已经启用 WebGPU 雷达计算 |
| HDRI / PBR Maps / glTF Models Loaded | 资源管理器已载入的相应资产数量 | 场景所有资产的总数、许可清单或完整来源核验 |
| JS Heap | 浏览器支持时的 JS 堆用量 | 显存总量或整台电脑内存占用 |

采集固定对照时，记录场景、扫描配置、浏览器后端与计算耗时。降低显示画质可以改变像素比、阴影等渲染设置，不会自动减少物理射线数量；降低扫描密度则会改变观测，不能只把它称作画质变化。

### 8.2 资源和许可要跟随各自内容

| 资源 | 仓库记录的来源与条款 | 使用时的边界 |
|---|---|---|
| Bistro 外景 | Amazon Lumberyard Bistro / ORCA，CC BY 4.0 | 保留署名与派生修改说明；是合成场景模型，不是真实激光扫描数据 |
| 云岭发卡弯、松溪丘陵平面线路 | Tomislav Bacinger `f1-circuits`，MIT | 线路经改编，高程、坡度和地形为合成，不代表原赛道实测地形 |
| HDRI、道路/墙面纹理等 | 清单列明的 Poly Haven 资源，CC0 1.0 | 颜色、照明和纹理不等于经过实测标定的激光返回；天空不会产生实体回波 |
| P02、W01、C03、T04 与载体 | 项目编写的几何/模型包，附带相应说明；部分使用 CC0 纹理 | 载体碰撞使用代理体；手持与背包无完整人体自遮挡模型 |
| 用户自己导入的 GLB/GLTF/OBJ | 由该模型原始来源决定 | 导入软件不会把第三方模型自动改成 MIT 或 CC0 |

统一查看 [资源来源说明](https://github.com/Hsief/FMCW-simulator/blob/main/docs/RESOURCES.md)、[逐项资产清单](https://github.com/Hsief/FMCW-simulator/blob/main/assets/manifest.json)、[Bistro 署名说明](https://github.com/Hsief/FMCW-simulator/blob/main/public/assets/bistro/ATTRIBUTION.md) 和 [山路来源说明](https://github.com/Hsief/FMCW-simulator/blob/main/public/assets/hills/NOTICE.txt)。加载页也按场景显示相应署名入口。许可状态来自随资源保存的 notice；性能面板的“CC0 Assets Loaded”只覆盖其统计的那一组资源。

### 8.3 文档页与功能状态

科研顶部“文档”含快速入口、能力矩阵和 GitHub 链接。新增的 **完整交互式教程 / Full interactive tutorial** 链接进入当前站点的 `tutorial/`，从网页顶部的文档页即可打开。

能力矩阵的 Implemented、Experimental、Planned 应连同旁边说明阅读。CARLA/Isaac 的后端选项与连接状态不能证明已经接通外部世界；本地算法桥接健康检查也不能代替外部仿真器数据链路验证。OSM GeoJSON 目前有源码解析函数，但没有编辑器里的文件导入按钮；OpenDRIVE/DEM 和在线瓦片同样不能按已完成 UI 教程描述。

上游算法接入说明已同步为 Open3D 0.19 DICP、作者 Dynamic-ICP 的 NDJSON 工作器，以及固定版本 FMCW-LIO 的 ROS 离线回放。具体依赖和实际验证状态以 [integrations/README.md](https://github.com/Hsief/FMCW-simulator/blob/main/integrations/README.md) 与 [validation.json](https://github.com/Hsief/FMCW-simulator/blob/main/integrations/validation.json) 为准。输出包含估计轨迹和累计地图，不据此宣称新增了全局回环 SLAM。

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
