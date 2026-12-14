# Urban point cloud mapping with Doppler odometry

This is the original mapping example and its reproduction record. For the velocity-coloured variant of the same result, see [mapping-doppler](../mapping-doppler/README.md).

![Single scan and estimated map](preview.png)

This is a run of the TypeScript sensor engine and the built-in [Doppler-Vel estimator](https://github.com/Hsief/FMCW-simulator/blob/d89cdc094796e3dd9cc7d5b975b7f3909c1aa12f/src/core/slam/algorithms.ts#L777-L863). It is independent of the external FMCW-LIO replay.

The urbanTraffic simulation produced 90 scans at 10 Hz with 16 rings and 360 azimuth samples. The maximum range was 70 m and the random seed was 917. The normal inertial configuration supplies angular rates at 100 Hz. The full configuration, observation digest and output poses are in [trajectory.json](trajectory.json). The observation digest is the native locked-sequence hash, not a checksum of the rendered image.

Panel a shows the points retained by the estimator in scan 45, counting from zero. Panel b accumulates the retained points of all scans in the simulation world frame. The white line is the estimated sensor path. Colour encodes elevation in both panels. The oblique views are centred at the estimated position of scan 45, with a wider field of view for the accumulated map.

The algorithm uses the known starting pose once. It estimates translational velocity from radial velocities and integrates angular rates for orientation. At each frame, the replay passes observations, nominal calibration and timing to the estimator, not object identities or reference poses. It excludes points marked dynamic by the estimator. The dense view uses the estimated rigid transform at each frame, with no additional deskew or loop closure. For every sample retained in the built-in display output, the script checks exact float32 agreement with the corresponding dense point. The [PLY preview](map-preview.ply) contains those display samples, not the full dense cloud.

## Reproduction

Use a clean checkout of commit d89cdc094796e3dd9cc7d5b975b7f3909c1aa12f with project dependencies installed. Copy replay.ts and render.py into the repository root. These scripts require Node with tsx and Python with NumPy and Matplotlib. The rendering script expects the Times New Roman Bold and Noto Serif CJK SC Bold font files in the directory named by TNR_DIR. Fonts are not distributed here.

    node --import tsx replay.ts
    TNR_DIR=/path/to/fonts python render.py

The three raw arrays are little endian float32 XYZ triples in metres. The pose entries in trajectory.json are translations in metres and xyzw quaternions, mapping the LiDAR frame into the world frame. Timestamps are seconds since the start of the simulated sequence.
