# Windows x64 原生 SDK 与示例包

**选对包。** 用[当前公开发布](RELEASE-v1.0.0.md)中的 Windows x64 包时，解压整个目录，然后启动 `start.cmd`；原生可执行文件在 `bin`。本页也保留 SDK 和历史验证的使用记录，按各节说明选择。

本页适用于含 `run_example.cmd` 的原生 SDK 示例包。使用当前统一发行包时，请先按[安装手册](https://hsief.github.io/FMCW-simulator/tutorial/index.html)运行 `start.cmd`，或直接调用 `bin/fmcw_dataset.exe`。

解压到可写目录，双击 `run_example.cmd`。每次运行会在 `runs` 下新建独立目录，
原始数据保存在 `data`，结果保存在 `results/report.json`，运行日志在同级目录。
示例固定随机种子 42，在动态场景生成 30 帧 FMCW、ToF 和 IMU 数据，再分别运行
Doppler IRLS 和 OLS，计算位姿、速度和观测误差。重复运行时目录名和耗时会变化。

## 运行条件

- 原生工具适用于 Windows x64。若缺少 MSVCP140、VCOMP140 或 VCRUNTIME140 系列 DLL，
  安装微软 [Visual C++ x64 运行库](https://aka.ms/vs/17/release/vc_redist.x64.exe)。
  本包使用 MSVC 19.44、Release、OpenMP。无需独立显卡。
- 评分与格式转换需能从命令提示符启动 `python`，版本 3.10 或以上，并安装 NumPy 1.23 或以上。
  缺少 Python 时仍会保留生成的数据。可选的 ToF 平移 ICP 依赖 SciPy。
- 推荐从 `cmd.exe` 进入解压后的 FMCW-Sim 目录执行下列命令。
  可用 `run_example.cmd --no-pause` 在脚本中调用。退出码 0 表示成功，1 表示运行失败，
  2 表示已生成数据但 Python 环境尚未满足要求。

```bat
python -m pip install "numpy>=1.23" scipy
bin\p1_verification.exe
bin\main_smoke.exe --threads 1 --repeats 31
bin\fmcw_dataset.exe --help
bin\fmcw_optics.exe --speckle
bin\fmcw_parity.exe
python -B -m unittest discover -s research -v
```

## 六自由度序列

下列命令生成 20 秒静止起步序列，再生成只含观测的 ROS 1 中间输入。第二步不需要安装 ROS。上游节点回放和带真值的离线评分见 [官方接入说明](FMCW_LIO_INPUT.md)。科研测试需要额外安装 SciPy。若环境已将 `OMP_NUM_THREADS` 限制为 1，下面的双线程命令会被拒绝。此时在当前命令提示符先执行 `set OMP_NUM_THREADS=2` 或把参数改成 `--threads 1`。

~~~bat
bin\fmcw_dataset.exe --trajectory-csv cpp_core\cli\imu_start.csv --scene street --rate 10 --frames 200 --columns 180 --level 0 --threads 2 --out street6
python research\fmcw_lio.py street6 wire6 --reserve-tail
~~~

## 自定义实验

以下输出名必须尚未存在。自定义扫描采用独立 CSV，表头是
`dt_scan,ux,uy,uz,ring`。示例中的四条射线只演示输入接口。

```bat
bin\fmcw_dataset.exe --out custom01 --rays research\example_rays.csv --rate 20 --frames 3
bin\fmcw_dataset.exe --out data01 --scene dynamic --frames 30 --level 1 --seed 42
python -B research\kit.py run data01 results01 --ablation --tof-icp --lag 10
```

详见 [科研工作流](https://github.com/Hsief/FMCW-simulator/blob/main/docs/RESEARCH_KIT.md)、[坐标及时钟约定](https://github.com/Hsief/FMCW-simulator/blob/main/docs/SPEC_CONTRACT.md)、
[验证结果](https://github.com/Hsief/FMCW-simulator/blob/main/docs/NATIVE_EXPERIMENTS.md)、[光学近似](https://github.com/Hsief/FMCW-simulator/blob/main/docs/OPTICS.md)和
[性能对照](https://github.com/Hsief/FMCW-simulator/blob/main/docs/NATIVE_BENCH.md)。文档中的 `build/fmcw_dataset` 在本包对应
`bin\fmcw_dataset.exe`。网页应用另行提供。

## Native SDK

Use the bundled static library `lib/fmcwsim.lib`, public headers in
`cpp_core/include` and matching Eigen sources in `third_party/eigen`.
An x64 Visual Studio developer prompt with a compatible compiler can build
the smoke example directly from the extracted directory.

```bat
cl /nologo /std:c++17 /O2 /MD /EHsc /utf-8 /openmp /DNDEBUG /Icpp_core\include /Ithird_party\eigen cpp_core\cli\main_smoke.cpp lib\fmcwsim.lib /Fe:local_smoke.exe
local_smoke.exe --threads 1
```

The archive includes Eigen 3.4.90 headers and notices, GoogleTest 1.15.2
license, native sources and tests, a Python experiment kit and a SHA256SUMS
manifest covering all other files. The native estimator examples assume a
fixed orientation and translational motion. They are synthetic integration
checks. Level 1 parameters and the experimental optical module have not been
calibrated against hardware.

To recreate the ZIP from the full project, supply matching upstream source
directories containing the exact Eigen headers with COPYING.* and GoogleTest
with LICENSE. Use a fresh output path. The packager expects the seven x64
executables and static library in a single Release directory.

```bat
python scripts\package_native.py --build build\release --eigen C:\deps\eigen --gtest C:\deps\googletest --output FMCW-Sim-Windows-x64.zip
```
