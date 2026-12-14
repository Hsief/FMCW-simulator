"""Independent NumPy replay of native-v1 post-detection measurements.

Inputs are ideal double-precision returns in the configured sign convention.
Counters are indexed by physical ray IDs or chronological IMU ticks, never
by the row number of a retained return. Log/cos can vary by ulps across libm.
"""
import numpy as np

_U = np.uint64
_MAX = float(np.finfo(np.float32).max)


def _mix(x):
    # Array arithmetic wraps modulo 2**64 even with a seed near UINT64_MAX.
    x = x + _U(0x9E3779B97F4A7C15)
    x = (x ^ (x >> _U(30))) * _U(0xBF58476D1CE4E5B9)
    x = (x ^ (x >> _U(27))) * _U(0x94D049BB133111EB)
    return x ^ (x >> _U(31))


def _key(cfg):
    seed = cfg["seed"]
    if cfg["level"] not in (0, 1) or not isinstance(seed, (int, np.integer)) or not 0 <= seed < 2**64:
        raise ValueError("expected native level 0/1 and a uint64 seed")
    return _mix(np.array([seed], dtype=_U))[0]


def _counter(key, stream, frames, ids):
    root = _mix(np.array([key ^ _U(stream)], dtype=_U))[0]
    return _mix(_mix(root ^ frames) ^ ids)


def _uniform(counter, lane=0):
    mantissa = _mix(counter ^ _U(lane)) >> _U(12)
    return (mantissa.astype(np.float64) + 0.5) * (2.0**-52)


def _normal(counter):
    return np.sqrt(-2.0 * np.log(_uniform(counter))) * np.cos(2.0 * np.pi * _uniform(counter, 1))


def _ids(values):
    x = np.asarray(values)
    if (x.ndim != 1 or x.dtype.kind not in "iuf" or not np.isfinite(x).all()
            or np.any(x < 0) or np.any(x > 2**32-1)
            or (x.dtype.kind == "f" and np.any(x != np.trunc(x)))):
        raise ValueError("frame and ray IDs must be one-dimensional nonnegative native indices")
    return x.astype(_U, copy=False)


def _quantize(x, step):
    if not step:
        return x
    # C++ round uses half away from zero. Avoid adding 0.5 before floor:
    # the predecessor of 0.5 would be rounded to 1 by the addition itself.
    take = np.abs(x) < step * 2**52
    q = x[take] / step
    whole = np.trunc(q)
    x[take] = np.copysign(np.abs(whole) + (np.abs(q-whole) >= 0.5), q) * step
    return x


def encode_velocity(cfg, values):
    """Convert already folded Doppler to the native half-open fp32 wire format."""
    v = np.asarray(values, dtype=np.float32)
    limit = float(cfg["velocity-limit"])
    if limit:
        outside = (v.astype(float) >= limit) | (v.astype(float) < -limit)
        v = np.where(outside, np.nextafter(v, np.float32(0)), v)
    return v


def lidar(cfg, frame_ids, ray_ids, ranges, doppler):
    """Return full-length (keep, range_m, doppler_mps). Apply keep before export."""
    key = _key(cfg)
    frames, ids = _ids(frame_ids), _ids(ray_ids)
    r = np.array(ranges, dtype=np.float64, copy=True)
    v = np.array(doppler, dtype=np.float64, copy=True)
    if not (frames.shape == ids.shape == r.shape == v.shape):
        raise ValueError("inconsistent return shapes")
    if not (np.isfinite(r).all() and np.isfinite(v).all()) or np.any(r < 0):
        raise ValueError("invalid ideal return")
    origin = r == 0
    sr, sv, rho = cfg["range-sigma"], cfg["doppler-sigma"], cfg["correlation"]
    step_r, step_v, limit = cfg["range-step"], cfg["doppler-step"], cfg["velocity-limit"]
    lo, hi = cfg["min_range"], cfg["max_range"]
    drop, outlier, scale = cfg["dropout"], cfg["outliers"], cfg["outlier-scale"]
    if (not np.isfinite([sr, sv, rho, step_r, step_v, limit, lo, hi, drop, outlier, scale]).all()
            or min(sr, sv, step_r, step_v, limit) < 0 or not 0 <= lo < hi <= _MAX
            or limit > _MAX or abs(rho) > 1 or scale < 1 or not (0 <= drop <= 1 and 0 <= outlier <= 1)):
        raise ValueError("invalid LiDAR replay config")

    def draw(stream):
        return _counter(key, stream, frames, ids)

    keep = _uniform(draw(10)) >= drop if drop else np.ones(r.shape, dtype=bool)
    if sr or sv:
        factor = np.where(_uniform(draw(11)) < outlier, scale, 1.) if outlier else 1.
        z = _normal(draw(12))
        if sr:
            r += (factor * sr) * z
        if sv:
            v += (factor * sv) * (rho*z + np.sqrt(1. - rho*rho) * _normal(draw(13)))
    _quantize(r, step_r)
    _quantize(v, step_v)
    if not (np.isfinite(r[keep]).all() and np.isfinite(v[keep]).all()):
        raise OverflowError("non-finite measured return")
    keep &= (r >= lo) & (r <= hi) & (origin == (r == 0))
    if limit:
        # Signed fmod avoids catastrophic cancellation near zero. Map both
        # half-period endpoints to -limit as specified by the native encoder.
        period = 2. * limit
        v = np.fmod(v, period)
        v[v >= limit] -= period
        v[v < -limit] += period
    if np.any(np.abs(v[keep]) > _MAX):
        raise OverflowError("velocity exceeds fp32")
    return keep, r, v


def imu(cfg, times, specific, gyro):
    """Replay one complete sequence. Drift starts at zero and crosses scan boundaries."""
    key = _key(cfg)
    t = np.asarray(times, dtype=np.float64)
    a, g = (np.asarray(x, dtype=np.float64) for x in (specific, gyro))
    if t.ndim != 1 or a.shape != (t.size, 3) or g.shape != a.shape:
        raise ValueError("expected IMU shapes (N,), (N,3), (N,3)")
    scales = [cfg[name] for name in ("accel-walk", "gyro-walk", "accel-sigma", "gyro-sigma")]
    if not np.isfinite(scales).all() or min(scales) < 0:
        raise ValueError("invalid IMU scales")
    stamps = t + cfg["imu-offset"]
    if (not all(np.isfinite(x).all() for x in (a, g, t, stamps))
            or np.any(np.diff(t) <= 0) or np.any(np.diff(stamps) <= 0)):
        raise ValueError("IMU replay requires finite samples and strictly increasing times")
    root_dt = np.sqrt(np.diff(t, prepend=t[:1]))[:, None]
    ticks = np.arange(t.size, dtype=_U)[:, None]
    axes = np.arange(3, dtype=_U)[None, :]

    def apply(x, sensor):
        drift = np.zeros_like(x)
        if scales[sensor]:
            increment = (scales[sensor] * root_dt) * _normal(_counter(key, 20+sensor, ticks, axes))
            drift = np.cumsum(increment, axis=0)
        if scales[sensor+2]:
            drift += scales[sensor+2] * _normal(_counter(key, 22+sensor, ticks, axes))
        y = x + drift
        if not np.isfinite(y).all():
            raise OverflowError("non-finite IMU measurement")
        return y

    return stamps, apply(a, 0), apply(g, 1)
