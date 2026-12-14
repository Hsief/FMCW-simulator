Figure 6 | Two independent experiments

To redraw both versions, place the two original JSON files in inputs/ beside
make_figure.py and run python make_figure.py (NumPy, Matplotlib; set CJK_FONT
to the path of a local Chinese font if NotoSansCJK-Regular.ttc is not installed
in /usr/share/fonts/opentype/noto). figure-assets/ contains both PDF and
450 dpi PNG renderings, plus the numerical tables used in the figure.
The script checks original byte hashes, trajectory alignment and coordinates,
per-frame class totals and all four per-instance series before plotting.

(a) Native street replay, ideal measurement configuration
Source: https://github.com/Hsief/FMCW-simulator/blob/v1.0.0/docs/paper/long/street-ideal.json
Protocol: https://github.com/Hsief/FMCW-simulator/tree/7cf69e4c811652cb5423e505d9df6a8c57b66939/benchmarks/odometry
Input SHA-256: 81cd17eeca167848b619b27b6e79285d357ccfaae98d6e9ad78acc8f9193bbb5
Input Git blob: b2da8e63fddf35d844c5c5cd6a44ea1ae1251535
The two official FMCW-LIO runs (series.true and series.false) share the
same wire digest 7ac7bb3c05da542b73d1048a1a9c16a9bba1dc4c759977285bbc202db8c45707.
Each stored plot series is Base64 encoded, zlib-compressed little-endian
float32. Columns t,distance,x,y,z,est_x,est_y,est_z,error use seconds and
metres. The figure uses all 121 stored plot samples (columns 0 and 8).
The full-run RMSE values 0.49411165 m and 0.59396944 m come directly from
report.arms.*.ate_rmse_m over 1,193 estimated poses after first-body-pose
alignment, not from those subsampled plot points. The two arms switch
Doppler processing, not the physical sensor.

(b) Browser simulator core, urbanTraffic; instance-reference support
Source: https://github.com/Hsief/FMCW-simulator/blob/b0dc48d633ed247a1f6162cd1fd0725cd7007223/scripts/audit_traffic.ts
Script Git blob: 9b51e043134a8aab1af5ef2c4b11a6c9b9bf313f
From that revision, install the project dependencies and run in the repository:
node --import tsx scripts/audit_traffic.ts urbanTraffic > audit-urban.json
Observed output SHA-256 (LF): 61b0a725592522a2557941b2f2e7d78e9131b950da93a5908dbec80d8dd0c32b
This result was rerun and matched the supplied audit file byte for byte.
The stationary sensor at (30,0,1.65) m sampled 12 scans at 10 Hz (indices
0–11), with 8 rings, 360 azimuth samples, 70 m maximum range and seed 917.
Of 27,812 returned points, 26,350 are static, 1,436 are on moving vehicles
and 26 are on pedestrians. The 270 flagged outliers are included, not a
fourth disjoint class. Each number in panel (b) is the hit count for one
object and one scan. All dynamic instances with at least one return are
included: ut_car_26, ut_car_45, ut_ped_20 and ut_ped_60. Numeric categories
for shading are 0, 1–4, 5–19, 20–49, 50–99 and 100 or more. Zero means no
return was assigned to the instance, not a detection failure. This is not a
detector or tracker result. No pose estimate from panel (a) is used here.
