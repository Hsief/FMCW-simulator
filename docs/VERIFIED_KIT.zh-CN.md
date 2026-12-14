# FMCW-Sim · Windows x64 离线验证包

**版本说明。** 以下三入口属于历史 Windows 验证包。当前公开 v1.0.0 安装包使用 [`start.cmd`](RELEASE-v1.0.0.md) 并把原生工具放在 `bin`，不要在当前包里寻找 `1_CHECK.cmd`。以下历史命令只用于已取得对应验证包的复查。

解压整个 ZIP 到可写目录。根目录包含三个入口、一个预生成样本和一份 SHA-256 清单。只有网页和仿真数据已打包，Python、科学计算库和微软运行库需要预装。首次使用前请将下载文件的 SHA-256 与发布者单独提供的值核对。清单能检测损坏，无法单独证明来源。

## 快速开始

安装 Python 3.11 或 3.12 并加入 PATH。按需双击下面的入口，也可在解压目录用 PowerShell 执行等效命令。

| 入口 | 命令 | 结果 |
|---|---|---|
| 1_CHECK.cmd | python -B run.py check | 校验清单，再用 Python 标准库独立计算两组各 6 条射线与各 20 个 IMU 采样。街道命中 3 次，有车辆时命中 5 次。 |
| 2_REPLAY.cmd | python -B run.py replay | 调用 C++ 生成 20 帧，独立重算命中、观测和 IMU，比对预存字节，导出两组输入并运行速度估计。 |
| 3_WEB.cmd | python -B run.py web | 启动仅本机可访问的网页，自动打开 http://127.0.0.1:38711/ ，按 Ctrl+C 结束。 |

重放需要 NumPy、SciPy 和微软 Visual C++ x64 运行库。联网准备环境可以执行以下命令。离线机器可事先转存匹配同一 Python 版本和平台的 wheel 文件，再用 pip 的 --no-index 和 --find-links 选项安装。

~~~powershell
python -m pip install numpy==1.26.4 scipy==1.13.1
~~~

缺少 VCOMP140、MSVCP140 或 VCRUNTIME140 系列 DLL 时，请安装 https://aka.ms/vs/17/release/vc_redist.x64.exe 。无需 CUDA。若端口占用，用 python -B run.py web --port 38712。浏览器使用 WebGL，推荐近期 Chrome 或 Edge。切换域名、端口或浏览器会改变本地录制数据的可见范围，清理站点前请下载数据集。网页启动与手算无需 NumPy 和 SciPy。

## 如何判断是否通过

1. 检查命令返回码和终端输出。每次重放写入独立的 runs/run-* 目录，包含 audit.json、scores.json 和输入文件。若校验、求解或写入失败，命令返回非零，保留现场。只在成功后使用报告。预生成的 sample 供只读对照。
2. 在 audit.json 查看 rays、hits、misses、actor_hits、observed、imu，以及逐项最大数值差。固定序列采用 10 Hz 扫描、200 Hz IMU、动态车辆、直线匀速载体、Level 1 统计扰动、随机种子 43。共发射 25,600 条射线。分析重放时记录 build.json 所列命令参数、构建依赖和 Git 基准。原生数据字节与样本不一致时，即使数值误差在验算容差以内也会单独报错。不同系统数学库可能影响末位。
3. private 内含真值，inputs/01 只提供 FMCW 与 IMU，inputs/02 只提供同几何的 ToF 对照与 IMU。两者共用几何测量，ToF 去掉多普勒列。清单验证两份输入的哈希，验算程序按帧和射线逐行核对几何。外部算法只挂载一种输入，禁止读取父目录、真值、另一组输入和评分脚本。包内示例展示文件接口，未提供操作系统级隔离。
4. scores.json 展示 OLS、IRLS 的速度、轨迹与相对位姿误差。求解器只接收 01 内的观测和扫描时序，估计结束后单独评分。示例假设载体朝向不变，仅演示接口，不能据此判断六自由度 SLAM 或真机收益。数值验算检查声明的生成规律。指定噪声、材料、丢点和异常率均未经硬件标定。

## 运行自己的六自由度样本

从解压目录执行。输出路径必须尚不存在。自定义方式可查 bin\fmcw_dataset.exe --help、cpp_core/cli/example_poses.csv 和 research/example_rays.csv。

~~~powershell
.\bin\fmcw_dataset.exe --scene dynamic --trajectory slalom --frames 50 --columns 43 --out my-run
python -B validation/verify.py my-run --out my-report.json
python -B validation/verify.py my-run --match my-report.json
python -B validation/blind.py my-run export/01 --sensor fmcw
python -B validation/blind.py my-run export/02 --sensor tof
~~~

完整验算可执行 python -B validation/check_native.py bin/fmcw_dataset.exe all-checks.json。它会在临时目录重建六种试验并故意注入 15 项错误，需额外磁盘空间。脚本只支持原生 v1 的 street、dynamic、tunnel，不覆盖自定义网格或网页录制。坐标采用世界 ENU、局部 FLU，默认远离为正，逐点时刻在半开区间内。更多说明见 validation/SCENE.md 和 validation/BLIND.md。

## 从原生射线生成光学拍频

先独立生成 Level 0 轨迹，不要用带有 Level 1 误差的 sample 作为输入。

~~~powershell
.\bin\fmcw_dataset.exe --out pair-data --scene dynamic --trajectory slalom --frames 30 --rate 10 --level 0 --columns 180 --threads 1
python -B validation/verify.py pair-data --out pair-audit.json
python -B validation/chirps.py pair-data --count 512 --seed 42 --snr-db -10 --out pair-check.json
python -B -m unittest validation.test_chirps -v
~~~

用 docs/reliability/chirps.json 对照 pair-check.json，逐项检查样本数、带符号的上下扫峰值及测距测速误差。参考实验抽取 512 个首回波，其中 17 个命中运动目标。每条射线单独合成复基带信号。完整扫描时序、光电探测器和多径未在该实验中标定，适用范围见 docs/CHIRPS.md。另可运行 .\bin\fmcw_optics.exe 做光束发散实验。

validation/inject.py 与 validation/blocks.py 用于另行准备实测残差库后的本地压力测试。包内不含该库。此类实验可能保留真实数据片段，请勿把生成的逐点数据当作纯合成样本公开分发。

## 网页与许可证

网页用于交互、录制和探索。访问 http://127.0.0.1:38711/?scene=alpine_pass&cruise=1 可体验环线。网页引擎和原生重放分开运行。build.json 的 web_build 若为 compat，表示使用离线兼容构建，Rapier 0.12.0，与仓库锁定版 0.21.0 有差别。具体版本和许可证在 site/licenses。外部桥接、实测点云和拟合参数未随包分发。

代码许可见 LICENSE。Eigen 头文件与许可位于 third_party/eigen。第三方资产清单见 assets/manifest.json、docs/RESOURCES.md、site/assets 各目录的 ATTRIBUTION.md 与 hills/NOTICE.txt。项目模型说明见 third_party/carriers 和 third_party/scenes。源码地址以 build.json 为准。

## 维护者重新打包

在 Windows 源码根目录完成 Release 编译和网页相对路径构建。把实际依赖的版本与许可证放入 dist/licenses，文件名如 three-0.187.0.txt。Eigen 参数指向包含 Eigen 和 COPYING.* 的源码根目录。运行示例命令，替换本地路径，兼容构建将 --web-build 改为 compat。

~~~powershell
python -B scripts/package_verified.py --build build/Release --site dist --web-build locked-vite --eigen ../eigen --output ../FMCW-Sim-Win64.zip
~~~

打包脚本要求 Git 工作树、Python 科学计算环境和可执行的 Windows 原生程序。它会重新生成合成样本并验算、筛选包内文件、记录 SHA-256、检查 ZIP CRC，拒绝覆盖已有文件。发布前检查 build.json 的 local_changes 为 false，并从全新解压目录重新运行三个入口。
