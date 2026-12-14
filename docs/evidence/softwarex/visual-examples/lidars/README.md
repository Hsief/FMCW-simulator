# Five simulated LiDAR profiles in a moving street scene

Use this example to compare the shape and colouring of the scans, not to rank hardware or estimators. The [scan guide](../../../../scan-patterns.md) explains which configuration controls are relevant.

![A vehicle and pedestrian observed with five LiDAR profiles](MultiLiDAR-EN.jpg)

The simulator starts each acquisition from the same platform state and moving objects in the Bistro exterior scene. The archived browser capture uses frame 12 at 1.200 s. The optical centre moves at 3.506 m/s. Each profile advances motion at its own firing times. This is a matched rescan, not a simultaneous array of five sensors.

The spinning and Risley prism profiles use time of flight and display a single colour. The other three use FMCW. Blue denotes approach and red denotes recession. The displayed FMCW velocities are all negative in this frame. Clipping at 6 m/s in either direction affects display only. Doppler noise, bias, ambiguity, quantization and injected outliers are disabled.

Each profile operates at 10 Hz. The profiles differ in field of view, range limits and sampling schedules. They illustrate possible configurations, not calibrated commercial products or performance rankings.

* [Profiles and angular coverage](https://github.com/Hsief/FMCW-simulator/blob/c3fed39aff2ae2e3185733b22be6dea45edb8976/src/core/motionComparison.ts#L18-L46)
* [Matched rescan and per-ray motion](https://github.com/Hsief/FMCW-simulator/blob/c3fed39aff2ae2e3185733b22be6dea45edb8976/src/core/motionComparison.ts#L178-L249)
* [Browser capture and export](https://github.com/Hsief/FMCW-simulator/blob/c3fed39aff2ae2e3185733b22be6dea45edb8976/src/App.tsx#L2187-L2223)
* [Capture metadata, source hashes and panel identifications](capture.json)

The panels preserve the original browser rendering. Only the panel labels, spacing and colour key were typeset again. The linked manifest describes the archived captures, not a new acquisition or a raw point cloud download.

## 同一动态街景下的五种激光雷达配置

![车辆、行人及五种扫描结果](MultiLiDAR-CN.jpg)

五种配置从同一时刻的载体和目标状态出发，分别按各自的发射时刻生成扫描。三种 FMCW 配置以颜色表示径向速度，蓝色表示接近，红色表示远离。两种飞行时间测距配置不提供多普勒观测，点云统一着色。配置间的视场、量程和发射时序均有差异，图中展示的是完整配置的采样效果。
