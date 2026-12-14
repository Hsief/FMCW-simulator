# FMCW-Sim documentation

[中文文档](README.md) · [Open the simulator](https://hsief.github.io/FMCW-simulator/) · [English user manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) · [Chinese user manual](https://hsief.github.io/FMCW-simulator/tutorial/index.html)

**Start here:** Follow [three first experiments](FIRST_EXPERIMENTS.md) to record and replay, run built-in odometry, and check car and pedestrian return identities. The [documentation catalog](CATALOG.md) describes every guide and historical record.

## Find a guide by task

| Task | Guide |
| --- | --- |
| Install, launch, and switch between Play and Research | [Getting started](getting-started.md), [User manual](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html) |
| Select a scanner, scan pattern, or carrier | [Scan patterns](scan-patterns.md), [Sensor designer](sensor-designer.md), [Carriers](CARRIERS.md) |
| Add vehicles and pedestrians, edit tracks, save and reopen a scene | [My scenes and timed trajectories](https://hsief.github.io/FMCW-simulator/tutorial/en/index.html#ch-world-s1-7) |
| Record and replay point clouds and IMU data | [Experiment workflow](EXPERIMENT_WORKFLOW.md), [Archive format and export](datasets.md) |
| Run built-in odometry and inspect estimates in the browser | [Evaluate with built-in methods](EXPERIMENT_WORKFLOW.md#11-run-a-built-in-method-in-the-browser) |
| Reuse the observations with external or custom algorithms | [Interfaces and examples](algorithm-integration.md), [DICP, Dynamic-ICP and FMCW-LIO](../integrations/README.md) |
| Acquire dynamic urban data for localization and object perception | [Urban traffic corridor](URBAN_RESEARCH.md), [Mapping replay](evidence/softwarex/visual-examples/mapping-doppler/README.md), [Five LiDAR profiles](evidence/softwarex/visual-examples/lidars/README.md) |
| Generate native data in batches and verify the measurement model | [Native experiment kit](RESEARCH_KIT.md), [Measurement contract](SPEC_CONTRACT.md), [Physical verification](reliability/README.md) |
| Resolve installation or runtime issues | [Troubleshooting](troubleshooting.md), [Windows notes](WINDOWS.md) |

## Save the right file

A project (`.fmcwproj.json`) restores simulation settings and actor trajectories. It does not contain recorded returns. Export it to transfer a scene between browsers or devices. A recording (`.fmcw4d.json`) preserves a sequence for replay and algorithm integration.

The online application follows the main branch. Offline packages correspond to their [release tags](https://github.com/Hsief/FMCW-simulator/releases).
