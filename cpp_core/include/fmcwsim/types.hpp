#pragma once

#include <Eigen/Core>
#include <Eigen/Geometry>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>
#include <type_traits>
#include <vector>

namespace fmcwsim {

using Vec3 = Eigen::Vector3d;
using Mat3 = Eigen::Matrix3d;
inline constexpr double kPi = 3.141592653589793238462643383279502884;

struct StateSE3 {
    Mat3 R_WB = Mat3::Identity();
    Vec3 p_WB = Vec3::Zero();
    Vec3 v_WB_W = Vec3::Zero();
    Vec3 a_WB_W = Vec3::Zero();
    Vec3 omega_WB_B = Vec3::Zero();
};

struct ExtrinsicSE3 {
    Mat3 R_BL = Mat3::Identity();
    Vec3 p_BL = Vec3::Zero();
};

struct SimConfig {
    ExtrinsicSE3 T_BL{};
    double dt_sync = 0.0;
    double sign = 1.0;
    double min_range = 0.05;
    double max_range = 300.0;
    double imu_hz = 200.0;
    double imu_epoch = 0.0;
    std::uint64_t global_seed = 42;
    bool test_prng_hook = false;  // Explicit determinism probe, disabled for ideal scans.
};

// Native arrays in increasing original ray index. No Eigen storage or implicit
// padding in these two records. They are independent of browser archive v1.
struct Point4D {
    float x, y, z, range, doppler, dt_scan;
    std::uint32_t ray_id, ring;
};

struct Point4DGT {
    double x, y, z, range, doppler, dt_scan, t_emit;
    double hit_x_W, hit_y_W, hit_z_W;
    double target_vx_W, target_vy_W, target_vz_W;
    std::uint32_t ray_id, ring, object_id, is_dynamic;
    Vec3 point_L() const { return {x, y, z}; }
    Vec3 hit_W() const { return {hit_x_W, hit_y_W, hit_z_W}; }
    Vec3 targetVelocity_W() const { return {target_vx_W, target_vy_W, target_vz_W}; }
};

static_assert(std::numeric_limits<float>::is_iec559 && sizeof(float) == 4);
static_assert(std::numeric_limits<double>::is_iec559 && sizeof(double) == 8);
static_assert(std::is_trivially_copyable_v<Point4D> && std::is_standard_layout_v<Point4D>);
static_assert(std::is_trivially_copyable_v<Point4DGT> && std::is_standard_layout_v<Point4DGT>);
static_assert(sizeof(Point4D) == 32 && sizeof(Point4DGT) == 120);

struct ImuSample {
    double t;
    Vec3 specific_force_B;
    Vec3 angular_rate_B;
};

struct Frame {
    std::vector<Point4D> points;
    std::vector<Point4DGT> truth;
    std::vector<ImuSample> imu;
};

}  // namespace fmcwsim
