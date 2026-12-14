# 运动平台与同帧截图

## 7. 动平台与真实 Doppler：专用同帧捕获

在正常网页地址后附加 **`?capture=motion&lang=en`** 打开专用入口。若地址原本已有查询参数，合并查询项，不得形成两个问号。该入口默认加载随网页附带的 Bistro 运动示例工程，保留完整资源目录后才能离线运行。它是独立的捕获页面，控件目前使用英文。

### 7.1 完成一次采集

1. 等待场景和载体载入。确认左下角为 Ready 状态。
2. 点击 **Drive for 2 s**。应用以受限油门推进实际刚体求解，按 10 Hz 扫描 20 个窗口；这里的 2 s 是仿真时间，不得求浏览器在墙钟 2 s 内完成。
3. 等待自动停止，查看左下角实际光心速度、时间、帧号和 X/Y/Z。速度没有达到 0.5 m/s 时，不能创建运动同帧对照。
4. 可先用 **Recorded motion frame** 选取已捕获的移动帧；本次演示可选 F12，其他场景以实际速度和位移为准。再点击 **Compare this moving frame**。等待五种扫描完成。页面将保持同一物理帧的载体和目标状态。
5. 依次点击 **(a) Moving scene** 与 **(b)–(f)**。保留同一镜头与视野，分别截取动态场景和五种点云。
6. 点击 **Export motion + points** 下载原始证据 JSON。仅有截图不足以重新核验速度与点数。

五种面板使用如下固定比较配置，均为 10 Hz。它们是可配置扫描机制示例，不是经过厂商标定的商业仪器复刻。

| 面板 | 扫描机制 / 测量类型 | 水平视场 | 垂直视场 | 通道 × 每通道采样 | 最大量程 |
|---|---|---:|---:|---:|---:|
| (a) | 动态三维场景 | 同一镜头 | 同一镜头 | 无点云统计 | — |
| (b) Mechanical ToF | 机械旋转 / ToF | 360° | −25°～15° | 32 × 160 | 120 m |
| (c) Raster FMCW | 双向光栅 / FMCW | 120° | −15°～15° | 24 × 140 | 200 m |
| (d) MEMS FMCW | MEMS 李萨如 / FMCW | 110° | −16°～16° | 20 × 120 | 160 m |
| (e) Adaptive ROI FMCW | 自适应 ROI / FMCW | 90° | −12°～10° | 24 × 150 | 260 m |
| (f) Risley ToF | 双棱镜花瓣 / ToF | 70.4° | −38.6°～38.6° | 18 × 140 | 190 m |

“通道 × 采样”是发射计划，`returns` 才是本帧实际返回数量。遮挡、视场、量程与场景表面使二者不同。不同扫描机制也不应要求相同点数。

### 7.2 选取捕获中的另一帧

点击 **Replay captured motion**，页面以 0.5× 标注重放已捕获帧；默认 10 Hz 序列每 200 ms 显示一帧并循环。滑动 **Recorded motion frame** 会暂停自动重放并选中真实记录的一帧。核对左下角时间和速度后，可以再点击 **Compare this moving frame**，为这个已记录的时刻创建五种扫描。

**Stop motion** 停止运行或重放。**Doppler view** 隐藏实体场景并显示实时点云。再次点击 Drive for 2 s 从当前物理状态继续；若要从同样初始条件重新做一次，应重新加载专用页面。

### 7.3 颜色和噪声范围

主色标映射真实带符号的径向速度，固定为 −6～+6 m/s。默认符号下，负值靠近为蓝色、零为白色、正值远离为红色。色标外的数值只发生颜色饱和，导出测量值不被截断。若修改了符号约定，以图例的“靠近/远离”标识和导出 `signConvention` 为准。

ToF 没有多普勒测量，显示中性灰；字段中的零占位不能解释为测得零速度。近零分类阈值为 ±0.05 m/s，与色标范围不同。动态命中数量根据点级参考标签统计，用于核查射线是否命中移动目标，标签不会改变点的速度颜色。

此演示关闭多普勒白噪声、偏置、模糊、速度量化和注入异常点；附带初始工程还把距离噪声、角噪声与随机丢点设为零。五种扫描共用同一个已经解算的物理帧，再按每束射线的时刻用显式恒定 twist 模型传播姿态。不是每束射线都重新做一次刚体求解。

一段向前运动可能大部分点都为负值，这是合理结果。不得为了得到红蓝各半的图像而改色，也不应将物体世界速度或车辆仪表速度直接当作点的径向多普勒。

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
