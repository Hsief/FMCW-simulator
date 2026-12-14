"""Publish an observation-only copy of a native v1 sequence. See BLIND.md."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

NS = 1_000_000_000
TOF = b"frame,ray_id,ring,dt_scan,x,y,z,range"
IMU = b"t,ax,ay,az,gx,gy,gz"
POINTS = {"tof": ("tof.csv", TOF), "fmcw": ("obs.csv", TOF + b",doppler")}
DECIMAL = re.compile(rb"-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")
UINT = re.compile(rb"(?:0|[1-9][0-9]{0,9})")


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def regular(root, name):
    path = root / name
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and not (
        getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT),
        "expected a regular, non-link input: " + name)
    return path


def unique(pairs):
    result = dict(pairs)
    require(len(pairs) == len(result), "duplicate config key")
    return result


def number(x):
    require(type(x) in (int, float) and math.isfinite(x), "invalid numeric calibration field")
    return float(x)


def config(root, sensor):
    path = regular(root, "config.json")
    require(path.stat().st_size <= 1 << 20, "oversized native config")
    cfg = json.loads(path.read_text(encoding="utf8"), object_pairs_hook=unique,
                     parse_constant=lambda _: require(False, "nonfinite config"))
    require(type(cfg) is dict and cfg["schema"] == "fmcwsim-native-v1", "unsupported schema")
    require([cfg[k] for k in ("world", "body", "sensor")] == ["ENU", "FLU", "FLU"],
            "unsupported coordinate convention")
    for key, limit in [("frames", 100000), ("rays_per_frame", 1048576)]:
        require(type(cfg[key]) is int and 1 <= cfg[key] <= limit, "invalid "+key)
    period, rate, hz = map(number, (cfg["frame_period"], cfg["rate"], cfg["imu_hz"]))
    require(1 <= rate <= 120 and abs(period*rate-1) < 1e-12 and 0 < hz <= 1e6,
            "invalid scan timing")
    sync, offset = number(cfg["dt_sync"]), number(cfg["imu-offset"])
    require(abs(sync) <= 1 and abs(offset) <= 1, "unsupported clock offset")
    r, p = cfg["R_BL"], cfg["p_BL"]
    require(type(p) is list and len(p) == 3 and type(r) is list and len(r) == 3 and
            all(type(row) is list and len(row) == 3 for row in r), "expected T_BL")
    r = [list(map(number, row)) for row in r]
    for i in range(3):
        for j in range(3):
            require(abs(sum(x*y for x,y in zip(r[i], r[j])) - int(i == j)) < 1e-10,
                    "nonorthogonal R_BL")
    a, b, c = r
    det = sum(a[i]*(b[(i+1)%3]*c[(i+2)%3] - b[(i+2)%3]*c[(i+1)%3]) for i in range(3))
    require(abs(det-1) < 1e-10, "improper R_BL")
    public = dict(schema="fmcwsim-native-v1", world="ENU", body="FLU", sensor="FLU",
                  frames=cfg["frames"], frame_period=period, rate=rate, imu_hz=hz,
                  p_BL=list(map(number, p)), R_BL=r)
    if sensor == "fmcw":
        require(number(cfg["sign"]) in (-1, 1), "invalid Doppler convention")
        public["sign"] = int(cfg["sign"])
    return public, cfg["rays_per_frame"], sync, offset


def first_tick(t, hz):
    k = t*hz
    nearest = round(k)
    return (nearest if abs(k-nearest) <= min(.125, 8*sys.float_info.epsilon*max(1, abs(k)))
            else math.ceil(k))


def validate_copy(root, stage, name, header, cfg, rays, sync, offset):
    # Keep the original wire bytes, including FP32 decimal precision. Only the
    # selected numeric schema is accepted, with no quoted strings or comments.
    nfields = header.count(b",")+1
    period, frames, hz = cfg["frame_period"], cfg["frames"], cfg["imu_hz"]
    first = first_tick(sync, hz)
    stop = first_tick((frames-1)*period + sync + period, hz)
    prev = (-1, -1)
    last_t = -math.inf
    count = 0
    digest = hashlib.sha256()
    with regular(root, name).open("rb") as src, (stage/name).open("xb") as dst:
        line = src.readline(1025)
        require(line in (header+b"\n", header+b"\r\n"), "unexpected header in "+name)
        while line:
            dst.write(line)
            digest.update(line)
            line = src.readline(1025)
            if not line:
                break
            count += 1
            if len(line) > 1024:
                raise ValueError("oversized CSV record")
            raw = line[:-2] if line.endswith(b"\r\n") else line[:-1] if line.endswith(b"\n") else line
            fields = raw.split(b",")
            if len(fields) != nfields or not all(DECIMAL.fullmatch(f) for f in fields):
                raise ValueError(f"invalid numeric row in {name} at line {count+1}")
            values = list(map(float, fields))
            if not all(map(math.isfinite, values)):
                raise ValueError("nonfinite measurement in "+name)
            if header == IMU:
                t = values[0]
                # Native IMU batches use the physical half-open grid. Clock
                # error moves labels only. No injected value is published.
                expected = (first + count - 1)/hz + offset
                require(last_t < t and abs(t-expected) <= 1/NS, "invalid IMU clock or missing tick")
                last_t = t
            else:
                require(all(UINT.fullmatch(f) for f in fields[:3]), "noninteger point identifier")
                frame, ray, ring = map(int, fields[:3])
                require(frame < frames and ray < rays and ring <= 0xffffffff and (frame,ray) > prev,
                        "out-of-range or unordered frame/ray/ring")
                prev = frame, ray
                require(0 <= values[3] < period, "beam time outside half-open scan")
                require(max(map(abs,values[3:])) <= 3.4028235e38, "point exceeds float32 range")
                require(values[7] > 0 and math.isclose(math.hypot(*values[4:7]), values[7],
                                                      rel_tol=1e-6, abs_tol=1e-8),
                        "invalid range or inconsistent XYZ")
    if header == IMU:
        require(count == stop-first, "IMU sample count does not match native clock")
    return count, digest.hexdigest()


def save(stage, name, data):
    encoded = (json.dumps(data, sort_keys=True, allow_nan=False, indent=2)+"\n").encode("ascii")
    with (stage/name).open("xb") as out:
        out.write(encoded)
    return hashlib.sha256(encoded).hexdigest()


def export(source, output, sensor):
    require(sensor in POINTS, "choose fmcw or tof")
    # Some Windows ACLs allow stat/read but disallow opening directories
    # for GetFinalPathNameByHandle. Verify identity again by device + inode.
    root = Path(os.path.abspath(source)).resolve() if os.name == "nt" else Path(source).resolve(strict=True)
    dest = Path(output)
    require(root.is_dir(), "source must be a native sequence directory")
    if os.path.lexists(dest):
        raise FileExistsError("output already exists")
    dest = Path(os.path.abspath(dest)).resolve() if os.name == "nt" else dest.resolve()
    require(root != dest and root not in dest.parents and dest not in root.parents,
            "source and output must be disjoint")
    for parent in dest.parents:
        if parent.exists():
            require(not parent.samefile(root), "output aliases the source")
            if os.name == "nt":
                require(not (parent.lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT),
                        "output parent must not be a reparse point")
    public, rays, sync, offset = config(root, sensor)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        stage = Path(temp)
        digests = {"config.json": save(stage, "config.json", public)}
        name, header = POINTS[sensor]
        points, digests[name] = validate_copy(root, stage, name, header, public, rays, sync, offset)
        samples, digests["imu.csv"] = validate_copy(root, stage, "imu.csv", IMU, public, rays, sync, offset)
        manifest = dict(schema="fmcwsim-blind-v1", sensor=sensor, points=points,
                        imu_samples=samples, sha256=digests)
        save(stage, "manifest.json", manifest)
        # Exclusive creation prevents overwriting even an empty existing output.
        # Publish the completion marker last. Never copy source metadata.
        dest.mkdir(mode=0o700)
        for filename in [*digests, "manifest.json"]:
            with (stage/filename).open("rb") as src, (dest/filename).open("xb") as dst:
                for chunk in iter(lambda: src.read(1 << 20), b""):
                    dst.write(chunk)
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--sensor", required=True, choices=POINTS)
    args = parser.parse_args()
    try:
        print(json.dumps(export(args.source, args.output, args.sensor), sort_keys=True))
    except FileExistsError:
        parser.error("output already exists, choose a new directory")
    except FileNotFoundError:
        parser.error("missing source or required input file")
    except (OSError, ValueError, TypeError, KeyError, OverflowError) as exc:
        parser.error(str(exc) if type(exc) is ValueError else "invalid configuration or unsafe/unavailable path")
