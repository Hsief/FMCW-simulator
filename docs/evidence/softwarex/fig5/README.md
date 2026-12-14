# Figure 5: Urban traffic acquisition / 都市交通采集

This file documents the historical urban acquisition example. For the current end-to-end scene, labels and score protocol, follow [Urban traffic corridor](../../../URBAN_RESEARCH.md).

[中文图](Fig5-CN.jpg) · [English image](Fig5-EN.jpg) · [Evidence index](../README.md) · [Live workbench](https://hsief.github.io/FMCW-simulator/?lang=en&scene=urbanTraffic)

- (a) is a crop of the unretouched [browser CI screenshot](urban-traffic.png). The scene is synthetic. The source revision was [c196382](https://github.com/Hsief/FMCW-simulator/commit/c19638272621ff6e832805a6fbe406a4f2e94f7b), [browser test 49252937010](https://github.com/Hsief/FMCW-simulator/actions/runs/49252937010). That browser run saved 8 frames and 11,058 points; it is not the point-cloud audit below.
- (b) and (c) plot the same separately generated browser-engine scan: `urbanTraffic`, seed 917, fixed identity orientation and position (30, 0, 1.65) m, 10 Hz, 8 rings, 360 azimuth samples, 70 m limit and per-ray motion evaluation. The selected scan is frame 0 (2,322 total points, 29 vehicle-labelled and 3 pedestrian-labelled, before the view is clipped).
- (b) uses the measured signed Doppler values (scale clipped at ±6 m/s). (c) uses independent simulator reference labels on identical points. It does not show algorithm outputs. The plots are top-down projections; axes are sensor-frame coordinates.
- Download [scan and reference view](urban-frame.json.gz) and [12-frame audit summary](urban-summary.json). These are evidence extracts, not full browser archives.

## Repeat

Copy [capture_evidence_figure5.ts](capture_evidence_figure5.ts) into `scripts/` of the pinned checkout and install its dependencies. The browser screenshot is an original CI artifact; the measurement/reference panels are reproduced by the following independent capture:

```bash
FIG5_OUT="$PWD/urban-frame.json" node --import tsx scripts/capture_evidence_figure5.ts urbanTraffic > urban-summary.json
```

With NumPy, Matplotlib, Pillow and Noto Sans CJK installed, place the capture JSON (or its gzip file) and the original screenshot beside [render.py](render.py), then run `python render.py`.

图 (a) 是真实浏览器运行画面的裁切，(b)(c) 是同一场景另行生成的第 0 帧，两幅点云共用测量坐标。按径向速度和按实例类型着色属于两种视图，不代表两次采集或检测结果。
