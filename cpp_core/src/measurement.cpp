#include "fmcwsim/measurement.hpp"
#include "fmcwsim/prng.hpp"

namespace fmcwsim {
namespace {

// Keep stream IDs stable across ablations. Stream 1 belongs to the P1 test hook.
enum Stream : std::uint64_t {
    Drop = 10, Outlier = 11, Range = 12, Doppler = 13,
    AccelWalk = 20, GyroWalk = 21, AccelWhite = 22, GyroWhite = 23
};

float checkedFloat(double x) {
    if (!(std::abs(x) <= std::numeric_limits<float>::max()))
        throw std::overflow_error("measurement exceeds finite fp32 range");
    return static_cast<float>(x);
}

double quantize(double x, double step) {
    if (step == 0 || std::abs(x) >= step * 0x1.0p52) return x;
    return std::round(x / step) * step;
}

float encodeVelocity(double v, double limit) {
    if (limit == 0) return checkedFloat(v);
    // IEEE remainder has two possible half-period endpoints. Choose -limit.
    double folded = std::remainder(v, 2.0 * limit);
    if (folded == limit) folded = -limit;
    const float encoded = checkedFloat(folded);
    // A value just inside the gate can round to its excluded fp32 endpoint.
    if (encoded >= limit || encoded < -limit) return std::nextafter(encoded, 0.0f);
    return encoded;
}

void observeRay(const MeasurementConfig& c, std::uint64_t frame,
                const Point4DGT& hit, std::vector<Point4D>& output) {
    if (!(hit.range >= 0) || !std::isfinite(hit.range) || !std::isfinite(hit.doppler) ||
        !hit.point_L().allFinite() || !std::isfinite(hit.dt_scan))
        throw std::invalid_argument("invalid ideal LiDAR return");
    const auto draw = [&](Stream stream) {
        return prng::Counter{c.seed, stream, frame, hit.ray_id};
    };
    if (c.dropout_probability > 0 && draw(Drop).uniform() < c.dropout_probability) return;

    double r = hit.range;
    double v = hit.doppler;
    if (c.range_sigma > 0 || c.doppler_sigma > 0) {
        const double scale = c.outlier_probability > 0 &&
            draw(Outlier).uniform() < c.outlier_probability ? c.outlier_scale : 1.0;
        const double z = draw(Range).normal();
        if (c.range_sigma > 0) r += scale * c.range_sigma * z;
        if (c.doppler_sigma > 0) {
            const double rho = c.correlation;
            const double y = rho * z + std::sqrt(1.0 - rho * rho) * draw(Doppler).normal();
            v += scale * c.doppler_sigma * y;
        }
    }
    r = quantize(r, c.range_step);
    v = quantize(v, c.doppler_step);
    if (!std::isfinite(r) || !std::isfinite(v))
        throw std::overflow_error("non-finite LiDAR measurement");
    if (r < c.min_range || r > c.max_range) return;

    Vec3 p = hit.point_L();
    if (r != hit.range) {
        // A hit at the optical origin has no recoverable ray direction.
        if (hit.range == 0 || r == 0) return;
        p = (p / hit.range) * r;
    }
    output.push_back({checkedFloat(p.x()), checkedFloat(p.y()), checkedFloat(p.z()),
                      checkedFloat(r), encodeVelocity(v, c.velocity_limit),
                      checkedFloat(hit.dt_scan), hit.ray_id, hit.ring});
}

}  // namespace

MeasurementModel::MeasurementModel(MeasurementConfig config) : cfg_(config) {
    const auto& c = cfg_;
    for (double value : {c.range_sigma, c.doppler_sigma, c.range_step, c.doppler_step,
                         c.velocity_limit, c.accel_sigma, c.gyro_sigma, c.accel_walk,
                         c.gyro_walk}) {
        if (!(value >= 0 && std::isfinite(value)))
            throw std::invalid_argument("noise scales, steps and limits must be finite and nonnegative");
    }
    if (!(std::abs(c.correlation) <= 1 && c.dropout_probability >= 0 &&
          c.dropout_probability <= 1 && c.outlier_probability >= 0 &&
          c.outlier_probability <= 1 && c.outlier_scale >= 1 && std::isfinite(c.outlier_scale)))
        throw std::invalid_argument("invalid correlation, probability or outlier scale");
    if (!(c.min_range >= 0 && c.max_range > c.min_range &&
          c.max_range <= std::numeric_limits<float>::max() &&
          c.velocity_limit <= std::numeric_limits<float>::max()))
        throw std::invalid_argument("invalid measured range or velocity gate");
    if (!c.accel_bias.allFinite() || !c.gyro_bias.allFinite() || !std::isfinite(c.imu_time_offset))
        throw std::invalid_argument("invalid IMU bias or timestamp offset");
}

void MeasurementModel::reset() noexcept {
    imu_ = ImuState{};
}

Observations MeasurementModel::observe(const Frame& ideal, std::uint64_t frame_id) {
    Observations out;
    out.points.reserve(ideal.truth.size());
    for (const auto& hit : ideal.truth) observeRay(cfg_, frame_id, hit, out.points);

    // Commit only after a whole batch succeeds, so retries start at the same tick.
    auto state = imu_;
    out.imu.reserve(ideal.imu.size());
    for (const auto& sample : ideal.imu) {
        const double dt = state.tick == 0 ? 0.0 : sample.t - state.previous_time;
        const double stamp = sample.t + cfg_.imu_time_offset;
        if (!std::isfinite(stamp) || !std::isfinite(dt) || !sample.specific_force_B.allFinite() ||
            !sample.angular_rate_B.allFinite() ||
            (state.tick && (dt <= 0 || stamp <= state.previous_time + cfg_.imu_time_offset)))
            throw std::invalid_argument("IMU samples must be finite with strictly increasing timestamps");
        const double root_dt = std::sqrt(dt);
        ImuSample measured{stamp, sample.specific_force_B + cfg_.accel_bias,
                          sample.angular_rate_B + cfg_.gyro_bias};
        for (unsigned axis = 0; axis < 3; ++axis) {
            const auto noise = [&](Stream stream, double sigma) {
                if (sigma == 0) return 0.0;
                return sigma * prng::Counter{cfg_.seed, stream, state.tick, axis}.normal();
            };
            state.accel_drift[axis] += noise(AccelWalk, cfg_.accel_walk * root_dt);
            state.gyro_drift[axis] += noise(GyroWalk, cfg_.gyro_walk * root_dt);
            measured.specific_force_B[axis] += state.accel_drift[axis] + noise(AccelWhite, cfg_.accel_sigma);
            measured.angular_rate_B[axis] += state.gyro_drift[axis] + noise(GyroWhite, cfg_.gyro_sigma);
        }
        if (!measured.specific_force_B.allFinite() || !measured.angular_rate_B.allFinite())
            throw std::overflow_error("non-finite IMU measurement");
        out.imu.push_back(measured);
        state.previous_time = sample.t;
        ++state.tick;
    }
    imu_ = state;
    return out;
}
}  // namespace fmcwsim
