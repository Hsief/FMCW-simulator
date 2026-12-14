# FMCW-Sim v1.1.0

[在线仿真](https://hsief.github.io/FMCW-simulator/) · [中文手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html) · [English manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)

## 本版功能

- **都市交通走廊。** 合成城市道路包含按路线运动的车辆和行人，适用于采集点云、惯性观测及逐回波物体归属。
- **我的场景。** 可在原预设上添加车辆和行人，按时间设置位置和航向，保存命名场景并重新打开。工程文件 `.fmcwproj.json` 可跨浏览器导入，不包含录制；完整序列另存为 `.fmcw4d.json`。
- **科研文档。** [文档索引](https://github.com/Hsief/FMCW-simulator/blob/v1.1.0/docs/README.md)按任务导航，涵盖采集、内置里程计、外部算法和评价参考。[运行实图](https://github.com/Hsief/FMCW-simulator/tree/v1.1.0/docs/evidence/softwarex/visual-examples)包括定位建图、多普勒着色及五种雷达配置。

## 文件与使用

| 文件 | 用途 |
| --- | --- |
| `FMCW-Sim-Windows-x64.zip` | Windows x64 网页和 C++17 原生工具 |
| `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04 / WSL x86_64 网页和原生工具 |
| `FMCW-Sim-Web.zip` | 不依赖 Node.js 的已构建网页 |
| `FMCW-Sim-Tutorial.zip` | 双语 HTML 手册 |
| `FMCW-Sim-Integrations.zip` | 外部算法桥接、转换和回放脚本 |
| `FMCW-Sim-Algorithm-Evidence.zip` | 本次构建的上游算法运行记录 |
| `REVISION.txt`、`BUILD-SOURCES.txt`、`SHA256SUMS.txt` | 源码、构建记录和校验值 |

完整解压后，Windows 运行 `start.cmd`，Linux 或 WSL 运行 `python3 start.py`。网页启动器需要 Python 3.11 或更新版本；Windows 二进制需要 Visual C++ x64 运行库。原生实验工具在 `bin/`。要生成可复现的输入、运行估计器并核对结果，请从[科研流程](https://github.com/Hsief/FMCW-simulator/blob/v1.1.0/docs/EXPERIMENT_WORKFLOW.zh-CN.md)开始。

内置里程计可在网页工作台运行。DICP 和 Dynamic-ICP 使用独立的 Python 依赖，FMCW-LIO 使用 ROS 1 离线回放，均按[算法接入说明](https://github.com/Hsief/FMCW-simulator/blob/v1.1.0/integrations/README.md)配置。项目代码采用 MIT 许可，第三方代码、数据和场景资源遵循各自的许可。
