# 常见问题与排查

## 11. 故障排查与可解释的结果

| 现象 | 先查什么 | 处理方式 |
|---|---|---|
| 车辆不动 | 按钮是运行还是暂停；焦点是否在输入框；是否驾驶模式 | 点运行、点空白画面、按 W；不得用目标速度数字代替实际速度 |
| 碰撞后载体无法移动 | 是否仍顶着墙、路线是否穿过障碍 | 松油门、S/Space 制动，倒车脱离；未录制时 R 回默认起点 |
| 点云看不到 | Bistro 默认显示层、当前回波数、场景显隐、传感器类型 | 开点云或盲驾；传感器页检查 FMCW/ToF 和视场；停住的旧帧不会自动变新 |
| Doppler 全零/灰色 | 是 ToF、输入缺 Doppler，还是视线确实零投影 | 查看字段审计与图例；不得通过随机噪声“做出颜色” |
| 大场景卡顿 | 渲染 FPS、LiDAR/SLAM 计算耗时、采样数 | 降显示画质/图层；必要时减采样、分段录制或单步；保留实验配置变化 |
| Bistro 载入失败 | 资产请求/完整解压/本地服务 | 重新加载；检查资产校验；暂用打开轻量城市场景 |
| start.cmd 没打开页面 | Python 命令是否可用、3000端口是否被占用 | 在终端手动启动查看错误；用打印的127.0.0.1地址访问 |
| 自动保存失败/配额不足 | 页面存储提示、IndexedDB权限、配额 | 不刷新；停止录制并立即下载完整序列；分段采集 |
| 刷新后列表有记录但没点云 | 仅恢复了目录 | 点击打开/恢复，等待校验及加载 |
| 换浏览器/端口后找不到记录 | origin和浏览器profile | 回原origin导出，再在新环境导入文件 |
| 导入JSON报错 | 工程文件还是完整序列；schema/hash | `.fmcwproj.json` 去工程恢复入口；未知/损坏归档不得手工删校验字段硬过 |
| IMU或TUM零匹配 | 单位/时间原点/窗口 | 统一秒和原点；核对 ns；不按行号附加假数据 |
| PLY导入失败 | 是否binary格式 | 浏览器只读ASCII PLY；上游binary PLY用专用点云工具查看或显式转换 |
| 桥接Failed to fetch | 服务是否运行、URL、浏览器本地网络权限 | 在相同环境启动前端与bridge；或离线运行 |
| 401 | token缺失或错误 | 使用当前服务启动时打印的token；重新粘贴 |
| 403 | origin不在允许列表 | 用准确 `--allowed-origin`，不带URL路径 |
| 400命令被拒 | shell字符、脚本路径/工作目录越界 | 命令写纯argv；将真实适配器放入允许根目录 |
| 413/超限 | 单帧请求>16MiB或>400000点 | 减少采集密度或显式拆分/预处理；不会静默截掉点 |
| 409 | 同一session有重叠帧请求 | 等上一帧返回，使用顺序runner |
| 外部算法timeout | 默认每次worker交互5s；依赖导入/配准太慢 | 检查 stderr、配置与环境，减少单帧负载后重试；当前 runner 没有 `--timeout` 选项；不应将超时轨迹当完整结果 |
| 运行按钮灰色 | 完整序列、归档标定、Doppler、所需IMU、JSON、连接token | 按页面逐项提示补正确输入；FMCW-LIO应走离线ROS |
| map已存在报错 | 默认输出重复使用 | 复制配置并改新output_map/output_manifest，同时改runner输出/核验路径 |
| 只有.partial | 上游失败或用户取消 | 保留日志分析；保留部分结果状态并检查退出原因 |
| FMCW-LIO没有位姿 | ROS依赖、初始化段、最后点后IMU、订阅与node.log | 用静止起步示例核对；`--reserve-tail`只处理尾部，不修复初始化失败 |
| ATE/RPE为N/A | 是否没有真实/参考轨迹 | 保留N/A或导入正确参考；不能用估计轨迹自己充当GT |
| 外部叠加轨迹整体偏移 | world gauge/外参/时间是否一致 | 先检查坐标定义；叠加不自动对齐，不据此单图宣称精度 |
| 选择CARLA/Isaac无新场景 | 当前只有后端描述，不是完整世界流适配 | 使用已实现的本地/自定义网格/Surfel路径，或开发真实外部世界桥接 |

桥接最大并发 session 数为 8；进程执行边界不等于操作系统沙箱。仅注册自己理解并信任的适配器。常见问题应先看明确错误和日志，再调整设置，不能用内部参考算法的输出替代失败上游并保留上游名称。

## 9. 常见问题与处理方法

| 现象 | 先检查 | 下一步 |
|---|---|---|
| 找不到“场景编辑器” | 是否在科研工作台、左侧栏是否收起 | 点顶部左面板图标，再选“场景编辑器” |
| Alt+K 关掉后车不走 | 快速操作会主动暂停 | 关闭对话框后点击运行 |
| 点击物体不能编辑 | 是否仍在驾驶、是否处于路线点选或测距模式 | 退出驾驶和其他拾取模式，直接从对象树选对象 |
| 选中某栋楼但改值无效 | 是否为程序化分块中的静态对象 | 对象树中的自定义实体才有当前更新路径 |
| 新导入模型没有纹理/无法加载 | 是否有外部 GLTF 依赖、OBJ MTL 或单位/朝向问题 | 使用自包含 GLB；查看控制台；在建模软件预处理 |
| 工程恢复后模型不完整 | 快照不打包全部模型资源，也无完整网格类型恢复 | 保留并重新导入原模型，检查后再录制 |
| 接收方恢复的路线或噪声配置不同 | 分享链接只包含精简字段 | 传工程配置；算法复现则传完整序列 |
| B 雷达为空或仍是上一个预设 | B 只在物理驾驶 tick 更新 | 进入驾驶并单步/继续运行；勿用历史滑块判断 B 同帧 |
| ToF 在双雷达窗有颜色 | 小窗用距离着色 | 该颜色不表示多普勒；以 ToF/N/A 和导出 modality 为准 |
| Doppler 图只有蓝色 | 当前运动可能主要接近可见表面 | 查看实际带符号值与色标，不得强制补红色 |
| Compare this moving frame 灰色 | 正在运行、计算中或光心速度小于 0.5 m/s | 完成运动并停止；选择实际捕获的移动帧 |
| PNG 缺少速度和图例 | 导出的是 WebGL 画布 | 用浏览器整页截图，同时保存原始 JSON |
| 拖回旧帧后地图没有回到旧状态 | 历史滑块只切换 active frame | 重新启动数据集回放；不应将累计结果当作该帧独有结果 |
| 8× 没达到八倍速度 | 计算/渲染与调度上限限制墙钟速度 | 观察耗时；需要批处理时用离线流程 |

---

### 9.4 常见现象与正确排查

| 现象 | 原因与处理 |
|---|---|
| 不点运行也有 F0 点云 | 重置会立即生成首帧，这是预期行为。 |
| 更改 IMU/SLAM 参数，结果未随配置更新 | 重置以创建使用新配置的实例；确认当前算法实际使用该字段。 |
| 旧「扫描模式」改了，图样不变 | 显式 `scanMechanism` 优先；去传感器设计器切机制。 |
| ToF 点全部零速度/灰色 | ToF 无 Doppler；不应将占位零喂给要求真实测速的算法。 |
| 速度数值 >6 m/s，却全是端点颜色 | ±6 是显示饱和范围；原数值仍保留。 |
| 一整帧只有蓝色/白色 | 所有有效径向速度可能同为负；读取数值确认，不添加不真实颜色。 |
| 0° 垂直界或 0 dB 输不进去 | 当前控件的 `||` 回退限制；垂直界可用 JSON；SNR 区域是局部实验，不能假设已设置 0。 |
| Beam Div. 显示 1，但未产生预期散布 | 新基底该字段未设，物理默认 0；显式输入并导出检查。 |
| 双雷达 B 不动 | 当前持续 B 求交仅物理驾驶分支；进入驾驶并运行；历史帧回看不重新求 B。 |
| 地图误差显示“未计算” | 本次评估以轨迹指标为准；地图误差空项按 N/A 处理，不计作零。 |
| RPE 10m/50m 为 N/A | 轨迹距离不足、没有完整参考位姿或没有合法配对；查看实际行程和 pair count。 |
| 有参考轨迹但速度误差 N/A | 参考轨迹不等于真实线速度；检查是否声明和导入参考速度。 |
| 暂停拖到历史帧后运行，没有从那一刻重新演化 | 时间轴只回看，求解器状态未回滚；重新实验请重置。 |
| PNG 没带速度色标或面板 | PNG 按钮仅导出 WebGL 画布；完整界面请浏览器截图。 |
| 没有 PNG/测距按钮 | 软件画布回退不显示完整 WebGL 工具栏；用快速操作和外部截图。 |
| 批量“长隧道/闭环”选择后场景不跟下拉一致 | 模板明确固定对应场景；以模板产生的实际 spec 和结果 CSV 为准。 |
| 增大点数后运行慢 | 全射线保留，计算量真实增加；降低播放速率/采样预算或用离线实验，降低画质不会减少物理采样数量。 |

以上排查基于本版实际实现。教程示例与参数说明用于帮助设计实验；精度、鲁棒性或优于另一算法的结论，需要以明确输入、失败记录和可复现结果为依据。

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
