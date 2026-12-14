# FMCW-Sim 文档

[English documentation](README.en.md) · [打开仿真平台](https://hsief.github.io/FMCW-simulator/) · [中文使用手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html) · [英文使用手册](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html)

**第一次使用：** 按[三个可以独立完成的仿真实验](FIRST_EXPERIMENTS.zh-CN.md)，依次验证采集与回放、内置里程计，以及车辆和行人的回波归属。要查全部文件及适用范围，打开[文档总索引](CATALOG.md)。

## 按任务查找

| 我要做什么 | 阅读入口 |
| --- | --- |
| 安装软件、运行程序、切换体验或科研模式 | [快速开始](getting-started.md)、[使用手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html) |
| 选雷达、设计扫描方式、配置载体 | [扫描模式](scan-patterns.md)、[传感器设计器](sensor-designer.md)、[载体说明](CARRIERS.md) |
| 添加车辆与行人、设置轨迹、保存后再次打开 | [我的场景与轨迹编辑](https://hsief.github.io/FMCW-simulator/tutorial/index.html#ch-world-s1-7) |
| 录制点云和 IMU，在数据集中心重新回放 | [科研实验流程](EXPERIMENT_WORKFLOW.zh-CN.md)、[数据格式与导出](datasets.md) |
| 直接运行内置里程计，查看轨迹和误差 | [平台内运行与验证](EXPERIMENT_WORKFLOW.zh-CN.md#11-用平台内置算法验证序列) |
| 把相同观测回放给外部算法或自研算法 | [接入协议与示例](algorithm-integration.md)、[DICP、Dynamic-ICP 和 FMCW-LIO 接入](../integrations/README.md) |
| 在动态道路中采集数据，验证定位、车辆或行人感知 | [都市交通走廊](URBAN_RESEARCH.zh-CN.md)、[定位建图实图与数据](evidence/softwarex/visual-examples/mapping-doppler/README.md)、[多雷达实图](evidence/softwarex/visual-examples/lidars/README.md) |
| 批量生成原生数据、检查坐标系或复现验证结果 | [原生实验工具](RESEARCH_KIT.md)、[测量约定](SPEC_CONTRACT.md)、[物理核验](reliability/README.md) |
| 排查安装、配置和运行问题 | [常见问题](troubleshooting.md)、[Windows 说明](WINDOWS.md) |

## 两种保存方式

- **工程**（`.fmcwproj.json`）恢复配置和轨迹，不包含已采集点云。网页「我的场景」保存在当前浏览器；跨设备时用工程文件导入。
- **完整录制**（`.fmcw4d.json`）用于回放和算法接入。导出后可脱离原浏览器存储复用。

在线站点随主分支发布。离线软件包与其 [Release 标签](https://github.com/Hsief/FMCW-simulator/releases) 对应。
