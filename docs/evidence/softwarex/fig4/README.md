# Figure 4 | First return on the same beam

Read this example for a controlled first-return measurement; use [the six-beam verification protocol](../../../reliability/README.md) before interpreting the picture as a quantitative result.

Run `python render.py` in this directory with Python 3 and Matplotlib. Both PDFs use vector curves and embedded fonts. PNG copies are 600 dpi. Set CJK_FONT to a local Noto Sans CJK font if it is not installed at the default Linux path.

## Input provenance

The data directory contains unmodified CSV files from [Hsief/FMCW-simulator v1.0.0](https://github.com/Hsief/FMCW-simulator/tree/v1.0.0/docs/reliability). SHA256SUMS lists their digests. See the [native scene geometry](https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/cpp_core/cli/dataset.cpp) and [six-beam hand check](https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/reliability/README.md). Files are grouped by scene and retain their original names.

Both rows use frame 0, ray 1, emitted at 0 s; the sensor origin is (0,0,1.65) m, velocity (5,0,0) m/s. The world beam direction is (0.96,0.28,0). Lines represent distance from the optical centre to the first surface, not Cartesian horizontal position. The two traces represent separate runs of the same beam, not two returns from one firing. Increasing range is positive.

- Street: the façade detail (ID 188) at y = 7.24 m gives 7.24 / 0.28 = 25.857142857 m. Its radial velocity relative to the sensor is (0 − 5) × 0.96 = −4.80 m/s.
- Dynamic: the oncoming vehicle (ID 1000000) moves at −4 m/s in x. At beam height its facing surface is x = 16 − 1.45 = 14.55 m, giving 14.55 / 0.96 = 15.15625 m. Its relative radial velocity is (−4 − 5) × 0.96 = −8.64 m/s. The actor origin is not the hit point.
- The first return shifts toward the sensor by 10.700892857 m. All displayed values are rounded only after calculation. The plotted reference values are checked against the observation files to within 0.000001 in their respective units. Rays 2 and 3 remain unchanged. The case verifies visibility ordering and velocity projection in this fixture; it is not a tracking performance measure.
