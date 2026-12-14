# Urban point cloud mapping, coloured by Doppler

Start with [the built-in mapping exercise](../../../../FIRST_EXPERIMENTS.md). This example shows measured signed Doppler and an estimated map; point colouring is not a trajectory or detector score.

![A single scan and an accumulated map coloured by signed radial velocity](preview.jpg)

This figure rerenders the [same Doppler-Vel urban replay](../mapping/README.md). The single scan, accumulated point coordinates and estimated poses are byte identical to the elevation coloured version. The replay now retains the original signed radial velocity for each point alongside its coordinates.

Both views use the same colour scale. Blue denotes approach, red denotes recession and the neutral colour denotes near zero radial velocity. The colouring retains the sensor relative observation at the original firing time, even when the point position is transformed to world coordinates. It does not represent an object velocity in the world frame. The white line is the estimated sensor path. The scale spans −12 to +12 m/s and no displayed return exceeded that range.

[The PLY preview](map-preview.ply) includes the additional per-vertex property `doppler_mps`. It contains the estimator's display samples, which are a subset of the full accumulation in the figure. The prior replay's [trajectory](../mapping/trajectory.json) remains unchanged.

## Reproduce the colour variant

Use the simulator at commit [d89cdc0](https://github.com/Hsief/FMCW-simulator/tree/d89cdc094796e3dd9cc7d5b975b7f3909c1aa12f) with its dependencies, and place [replay.ts](replay.ts) and [render.py](render.py) in the checkout root. The raw Doppler files are little endian float32 values in point order. Set `TNR_DIR` to a directory with the corresponding font files. The archive does not distribute fonts.

```text
node --import tsx replay.ts
TNR_DIR=/path/to/fonts python render.py
```

[Reproduction hashes](manifest.json) record the shared geometry and the newly exported radial velocity fields.
