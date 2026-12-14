# 科研工作台：录制、回放与原生试验

**操作入口。** 请先按[短序列示例](FIRST_EXPERIMENTS.zh-CN.md)完成一次录制和重新导入。本页继续说明工作台如何与原生扫描表、命令行与评价流程交换数据。

## 快速试跑山路

从[云岭发卡弯](https://hsief.github.io/FMCW-simulator/?scene=alpine_pass&cruise=1)或[松溪丘陵](https://hsief.github.io/FMCW-simulator/?scene=ridge_loop&cruise=1)进入自动驾驶。按 WASD 接管，C 换视角。点击右下方高程图或峰顶、谷底按钮跳转。跳转将重置轨迹和巡航，采集时禁用。详见[山路实验与数据来源](HILL_ROUTES.md)。

## 第一次采集

[大场景入口及里程表](XL_SITES.md) · 从默认汽车起点点击 **设路线 → 北侧大环线 → 开始沿路线物理自动驾驶**。

1. 将离线网页包完整解压。在 Windows 双击 `start.cmd`，或在解压目录执行 `python start.py`。首次加载 Bistro 会读取约 56 MiB 的本地街区资源。保留终端窗口，结束时按 Ctrl+C。
2. 进入 Bistro 后，按 W/S 驾驶，A/D 转向，空格制动，C 切换视角。无人机使用 E/Q 升降。需要换场地时，先停下并保存当前采集。按 Alt+K 可暂停并打开快速操作。
3. 选择 T04 和四足机器人，在廊道入口按“采集”。短距离移动后停止采集。在“科研 → 数据集”下载完整序列。请保留原始 .fmcw4d.json 文件，浏览器本地记录可能随站点数据一起清除。
4. 从“数据集”导入序列并开始“观测序列回放”，在“算法中心”查看可用算法。从“实验评估”运行同一观测的算法比较。比较前先核对场景、随机种子和观测哈希。无参考轨迹时，不能解释 ATE。
5. 在科研工作台拖动侧栏或时间轴边界调整大小，双击复位。也可聚焦分隔条用方向键调整。较窄屏幕默认让出左栏，通过顶部面板图标切回。Alt+K 可以在暂停的同一帧查看原始场景、Doppler 扫描及累积地图。显示切换后，按“运行”继续。

“保存工程”记录配置，完整观测要另行导出。开启多雷达前，确认显示的是主传感器还是辅助传感器。手持和背包只显示设备。步行起伏进入传感器轨迹，未建模人体自遮挡。

### 常用入口

| 本地地址附加参数 | 用途 |
|---|---|
| `?scene=gallery_t04&carrier=quadruped` | 薄目标、室外到廊道的几何过渡 |
| `?scene=garage_p02&carrier=mobile_robot` | 重复立柱和低矮通行空间 |
| `?scene=warehouse_w01&carrier=handheld` | 货架遮挡与近距离扫描 |
| `?scene=freight_c03&carrier=uav` | 集装箱和低空视角 |
| `?scene=bistro_exterior&carrier=vehicle&mode=research&lang=en` | 英文导航和研究工作台 |

## 将扫描设计交给 C++

网页与原生程序可以交换一帧的名义射线表。二者仍独立运行。先在“传感器设计”确定扫描机制、频率与逐点计时，应用到工作台，再按 Alt+K 打开“原生实验”。下载 `rays.csv` 到原生包目录，复制弹窗中与当前扫描频率对应的命令。以 10 Hz 为例，在包含 bin 和 research 的目录中运行

~~~powershell
.\bin\fmcw_dataset.exe --out run01 --scene street --level 1 --seed 2026 --rate 10 --rays rays.csv
python research/kit.py run run01 scores01 --ablation
~~~

每次使用新的输出目录。回到网页，在“结果对照”里打开 `scores01/report.json`。批量实验则加载 `summary.json`。显示表格只在本机解析数据，数据不会上传。✕ 表示算法失败，— 表示缺项。Hits 是实测保留数。多普勒 RMSE 属于输入序列，各算法行重复显示同一数值。

射线顺序定义 ray_id。列依次为帧内秒数、FLU 单位向量三分量和通道号。时刻须位于 [0, T)，每表不超过 1,048,576 条。导出时遇到旧网页将射线放在周期终点的扫描模式会明确报错。可改为符合区间的自定义表，不能擅自删掉最后一条或把它提前。扫描率支持 1 至 120 Hz。非重复图案的单帧表会被重复使用。原生连续 Risley 模式请单独用 `--pattern risley`。

传递的内容不含网页世界、车辆轨迹、杆臂、噪声、反射率或历史观测。原生 CLI 使用独立的街道、动态道路或隧道算例，车体定姿沿 +X 以 5 m/s 行驶，光心在机体坐标 (0,0,1.65) m。与完整网页场景作数值比较前，必须明确对齐全部物理条件。[逐点对照](PARITY.md)给出了已经核验的范围。

## 复现实验

在 Windows 原生包双击 `run_example.cmd`。它用相同观测运行两种平移估计器，并保留每次输出。已安装 Python 3.10+、NumPy 和 SciPy 时，还可运行

~~~powershell
.\bin\fmcw_dataset.exe --out sample --scene dynamic --frames 30 --seed 42 --level 1
python research/kit.py run sample results --ablation --tof-icp --lag 10
python research/kit.py sweep bin/fmcw_dataset.exe study --seeds 42 43 --scenes street tunnel dynamic --sigmas 0.05 0.2 --frames 15 --lag 10
~~~

10 Hz 下 lag 10 对应 1 秒。实际滞后是帧数乘周期。观测和真值独立存储，算法只应读取分配给自己的观测文件、名义时钟和可用外参。公开盲测时请在独立目录或容器里运行算法，将所有参考文件留在评分侧。文件边界不等同于操作系统隔离。

## 常见问题

- **页面加载失败**。确认通过本机 HTTP 地址打开，检查浏览器 WebGL、解压是否完整，以及 3000 端口是否被占用。若软件渲染帧率低，先降低画质或使用 T04，再降低扫描密度。固定科研对照时请勿在组间更改密度。
- **找不到动态库**。按 [Windows 说明](WINDOWS.md) 安装 VC++ x64 运行库。原生工具独立于 Python，研究评分依赖 NumPy。
- **桥接无法连接**。先运行 [本机协议测试](../bridge/README.md)，确认地址、令牌和源站设置。受限主机可以通过文件离线回放。请勿把令牌放入工程或分享链接。
- **没有点或没有轨迹分数**。检查量程、扫描角、遮挡和丢点概率。无匹配回波、完整轨迹缺失或有效间隔不足时应保留失败状态。三维速度估计还需要足够多的非共面射线方向。
