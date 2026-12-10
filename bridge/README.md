# FMCW-SLAM Studio — Local Research Bridge Service

Run external **Python**, **C++**, **ROS2**, or **Docker** SLAM algorithms (such as `FMCW-LIO`, `FAST-LIO2`, `KISS-ICP`, or your own research code) locally on Ubuntu, WSL2, or Docker while using the browser-based **FMCW-SLAM Studio** as the digital twin & evaluation workstation.

## Quick Start (Ubuntu / WSL2)

```bash
python3 bridge/bridge_server.py --host 127.0.0.1 --port 8765 --data-dir ./datasets
```

## Docker Deployment

```bash
docker build -f bridge/Dockerfile -t fmcw-slam-bridge .
docker run --rm -p 8765:8765 -v $(pwd)/datasets:/workspace/datasets fmcw-slam-bridge
```

## Binary Point Cloud Wire Protocol (`40 bytes / point`)

- Header (`16 bytes`, Little-Endian): `uint32 magic (0x464D4357 'FMCW')`, `uint32 frameIndex`, `uint32 pointCount`, `uint32 version (1)`
- Point Record (`40 bytes`, Little-Endian): `float32 x, y, z, intensity, doppler, rangeStd, dopplerStd`, `uint32 ring`, `int64 timestampNs`
- Coordinates: **ROS REP-103** (`+X` forward, `+Y` left, `+Z` up), Quaternion order `(x, y, z, w)`, integer nanosecond timestamps preserved losslessly via `BigInt64Array` / `int64_t`.
