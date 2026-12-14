# 安装与启动

## 1. 选择安装方式

### 1.1 在线体验、Release 与源码的区别

| 使用目的 | 入口或文件 | 要安装什么 | 能完成什么 |
|---|---|---|---|
| 立即驾驶、设计传感器、录制短序列 | [在线工作台](https://hsief.github.io/FMCW-simulator/) | 支持 WebGL2 的现代浏览器 | 浏览器物理仿真、内置参考算法、数据集导入导出；不需要账号或 API Key |
| Windows 本地网页与原生生成器 | `FMCW-Sim-Windows-x64.zip` | Python 3.11+；原生程序另需 Microsoft Visual C++ x64 运行库 | 已编译网页、Windows x64 原生可执行程序、桥接与适配器源码 |
| Ubuntu / WSL 本地网页与原生生成器 | `FMCW-Sim-Ubuntu22-x86_64.tar.gz` | Ubuntu 22.04+ x86_64、Python 3.11+、`libgomp1`、`libstdc++6` | 与统一 Release 对应的 Linux 原生工具和网页 |
| 仅部署离线网页 | `FMCW-Sim-Web.zip` | Python；统一手册建议 3.11+ | 编译完成的前端与内置算法；不含上游算法运行环境 |
| 为自己的主机安装上游算法 | `FMCW-Sim-Integrations.zip` 或完整源码 | Git；DICP 和 Dynamic-ICP 建议 CPython 3.11，x86_64 上亦可用 3.12；FMCW-LIO 另需 Linux ROS 1 环境 | 真实 DICP、Dynamic-ICP、FMCW-LIO 的适配、回放与地图输出 |
| 修改代码或自建网站 | Git 源码 | Node.js 22.12+、Bun，或 npm；C++ 部分另装编译链 | 开发、测试、网页构建、原生编译 |

发布资产从 [v1.0.0 Release](https://github.com/Hsief/FMCW-simulator/releases/tag/v1.0.0) 下载。文件名、源代码版本和完整性校验分别见 `README-RELEASE.txt`、`REVISION.txt`、`build.json` 与 `SHA256SUMS.txt`。上游依赖是可选安装项，未包含在浏览器执行环境中。

### 1.2 Windows Release：从解压到打开网页

1. 将整个 ZIP 解压到可写目录，例如 `D:\FMCW-Sim`。不得在压缩包预览窗口内运行，也不得只复制 `index.html`。
2. 安装 Python 3.11 或更新版本，确认 PowerShell 执行 `py -3 --version` 或 `python --version` 能找到它。
3. 双击 `start.cmd`。启动器优先使用 `py -3`，否则使用 `python`。
4. 保持终端窗口打开。浏览器会尝试自动打开 `http://127.0.0.1:3000/`；也可以手动输入这个地址。
5. 在终端按 `Ctrl+C` 结束本地网页服务。关掉浏览器标签不会自动停止服务。

启动器只提供 `site/` 静态网页，绑定 `127.0.0.1:3000`。如果提示端口占用，先结束已有的本地服务，再重试。不得通过 `file://` 双击 `site/index.html`，否则 JavaScript 模块、WASM 和资产可能无法正常加载。

运行原生工具时，在解压目录打开 PowerShell：

```powershell
.\bin\main_smoke.exe --threads 1
.\bin\fmcw_dataset.exe --scene street --trajectory slalom --frames 30 --rate 10 --columns 180 --out sample01
```

`sample01` 必须不存在；更换输出目录名称便可保留多次独立实验。原生测量生成器不需要 Node.js。缺少 VC++ 运行库时，Windows 可提示 DLL 缺失；这是原生程序启动环境问题，与网页中是否能看到车辆无关。

### 1.3 Ubuntu 与 WSL

解压 Linux Release，在它的目录中运行：

```bash
python3 start.py
```

原生程序示例：

```bash
./bin/main_smoke --threads 1
./bin/fmcw_dataset --scene dynamic --frames 30 --rate 10 --columns 180 --level 1 --seed 42 --out sample01
```

若缺少系统运行库，在 Ubuntu 安装 `libgomp1` 与 `libstdc++6`。WSL 中运行 Linux `.tar.gz` 里的二进制；Windows `.zip` 中的 `.exe` 则是 Windows 程序。Windows 浏览器访问 WSL 的 localhost 是否可用，取决于本机 WSL 网络设置；连接失败时可把网页与桥接都运行在同一个环境，或者采用离线文件流程，离线流程不依赖网页桥接连接。

### 1.4 源码安装：与 CI 一致的 Bun 路径

锁定的 Vite 为 8.4.2，要求 Node `^20.19.0 || >=22.12.0`；本项目 CI 使用 Node 22。建议直接选择 Node 22.12+，不得沿用旧文档的 Node 18 要求。Bun 锁文件为 `bun.lock`；复现当前依赖时使用 `--frozen-lockfile`。

```bash
git clone https://github.com/Hsief/FMCW-simulator.git
cd FMCW-simulator
git checkout v1.0.0
bun install --frozen-lockfile
bun run assets:verify
bun run dev
```

打开 `http://localhost:3000/`。开发命令由 `package.json` 指定 `--port=3000 --host=0.0.0.0`；它与 Release 启动器的仅本机绑定不同。需要局限在本机时，可直接运行 `bunx vite --port 3000 --host 127.0.0.1`。

npm 也可运行同一组脚本：`npm install`、`npm run dev`、`npm run build`。但项目提交的是 Bun 锁文件，npm 的重新解析结果不保证与已验证锁定依赖完全相同。此处没有要求或提供 OpenAI API Key。

常用开发命令：

| 命令 | 作用 | 何时使用 |
|---|---|---|
| `bun run dev` | Vite 开发服务器，端口 3000 | 修改前端、交互调试 |
| `bun run lint` / `bun run typecheck` | TypeScript 静态检查 | 修改 TS/TSX 后 |
| `bun run test` | 准备模型，再运行 `src/core/*.test.ts` | 检查核心逻辑 |
| `bun run assets:verify` | 校验资产清单 | 下载源码后检查资产是否完整 |
| `bun run assets:fetch` | 下载缺少的清单资产 | 资产校验明确报告缺失时 |
| `bun run build` | 生成可相对路径部署的 `dist/` | 本地离线包或普通静态站点 |
| `bun run preview --port 4173 --host 127.0.0.1` | 预览已生成的 `dist/` | 检查生产构建 |
| `VITE_BASE_PATH=/FMCW-simulator/ bun run build` | 构建 GitHub Pages 子路径站点 | 部署到项目同名子路径 |

Windows PowerShell 设置 Pages 基址时用 `$env:VITE_BASE_PATH='/FMCW-simulator/'`，再执行 `bun run build`。普通本地 Release 构建使用相对基址 `./`，无需设置这个变量。

### 1.5 原生 C++ 编译

需要 CMake 3.20+、C++17 编译器、Eigen 3.4+ 的 CMake 配置；完整并行测试还需要 OpenMP。GoogleTest 1.15.2 由 FetchContent 按固定 SHA-256 下载。Ubuntu 可安装 `build-essential cmake ninja-build libeigen3-dev`，然后：

```bash
cmake -S cpp_core -B build/p1 -DCMAKE_BUILD_TYPE=Release
cmake --build build/p1 --parallel
ctest --test-dir build/p1 --output-on-failure
build/p1/main_smoke --threads 1
build/p1/main_smoke --threads max
```

无网络构建可以指定 `-DFETCHCONTENT_SOURCE_DIR_GOOGLETEST=/path/to/googletest-1.15.2`；已安装 GTest 1.12+ 时可用 `-DFMCWSIM_SYSTEM_GTEST=ON`。只需要串行库时使用 `-DFMCWSIM_OPENMP=OFF -DBUILD_TESTING=OFF`。串行构建不能据此声称验证了并行确定性。Windows 用对应的 Visual Studio CMake 构建链，构建时加 `--config Release`；安装位置需要匹配 Eigen3 配置。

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

## 首次启动的验收步骤

1. 在项目根目录执行本章所列启动命令，通过终端打印的地址打开工作台。不要直接双击模拟器根目录的 `index.html`。仅离线使用手册可通过文件直接打开。
2. 首次进入 Bistro 时，等待街区加载完成。若加载持续缓慢，选择轻量城市场景；切换后再开始录制，不混用两个场景的数据。
3. 确认画面、载体与当前帧点云均已出现。在线体验无需安装 C++ 或 ROS；只有生成原生数据或接入相应上游算法时才安装其依赖。
4. 下载发布版后应保留压缩包中的目录结构，并核对 `REVISION.txt` 和 `SHA256SUMS.txt`。若本机已有旧版，解压到新目录，不覆盖既有记录或配置。浏览器存储按站点来源隔离，切换域名或端口前请先导出要保留的记录。
