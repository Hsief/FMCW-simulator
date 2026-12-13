#pragma once
#include "types.hpp"

namespace fmcwsim {

// Level 1 post-detection model. All noise scales are standard deviations.
struct MeasurementConfig {
    std::uint64_t seed = 42;
    double range_sigma = 0.0;            // m
    double doppler_sigma = 0.0;          // m/s, in the configured Doppler sign
    double correlation = 0.0;            // [-1,1], before gating/quantization
    double range_step = 0.0;             // m, zero disables rounding
    double doppler_step = 0.0;           // m/s, zero disables rounding
    double velocity_limit = 0.0;         // m/s, zero disables wrapping
    double dropout_probability = 0.0;
    double outlier_probability = 0.0;
    double outlier_scale = 10.0;         // multiplier on both sigmas, >= 1
    double min_range = 0.0;              // m, inclusive measured-range gate
    double max_range = std::numeric_limits<float>::max();

    Vec3 accel_bias = Vec3::Zero();      // m/s^2, B frame
    Vec3 gyro_bias = Vec3::Zero();       // rad/s, B frame
    double accel_sigma = 0.0;            // m/s^2 per sample, per axis
    double gyro_sigma = 0.0;             // rad/s per sample, per axis
    double accel_walk = 0.0;             // (m/s^2)/sqrt(s)
    double gyro_walk = 0.0;              // (rad/s)/sqrt(s)
    double imu_time_offset = 0.0;        // s, added to reported IMU timestamps only
};

// Only this output crosses the algorithm boundary. A dropout can change
// point count, so evaluation must join observations to truth by ray_id.
struct Observations {
    std::vector<Point4D> points;
    std::vector<ImuSample> imu;
};

class MeasurementModel {
public:
    explicit MeasurementModel(MeasurementConfig config = {});
    // Use one instance per sequence. IMU inputs must be strictly chronological.
    // Reads only ideal.truth and ideal.imu to avoid intermediate fp32 rounding.
    Observations observe(const Frame& ideal, std::uint64_t frame_id);
    void reset() noexcept;

private:
    struct ImuState {
        std::uint64_t tick = 0;
        double previous_time = 0.0;
        Vec3 accel_drift = Vec3::Zero();
        Vec3 gyro_drift = Vec3::Zero();
    };
    MeasurementConfig cfg_;
    ImuState imu_;
};
}  // namespace fmcwsim
