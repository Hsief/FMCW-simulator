#include "fmcwsim/measurement.hpp"
#include "fmcwsim/simulator.hpp"
#include <gtest/gtest.h>
#include <algorithm>
#include <cstring>
#include <iostream>

namespace fmcwsim {
namespace {

Frame returns(std::uint32_t count) {
    Frame f;
    f.truth.reserve(count);
    for (std::uint32_t i = 0; i < count; ++i) {
        Point4DGT hit{};
        hit.x = 6;
        hit.y = 8;
        hit.range = 10;
        hit.doppler = -2;
        hit.ray_id = i;
        hit.ring = i % 7;
        hit.dt_scan = 0.1 * i / count;
        f.truth.push_back(hit);
    }
    return f;
}

TEST(Measurement, IdentityAndImmutableTruth) {
    TriangleMesh wall;
    wall.addQuad({12,-10,-10}, {12,10,-10}, {12,10,10}, {12,-10,10}, 8);
    Scene scene;
    scene.mesh = SAHBVH(wall);
    auto motion = AnalyticTrajectorySE3::constantTwist(Vec3::Zero(), {1,0,0}, {0,0,0.4});
    auto ideal = Simulator().simulate(scene, motion, SolidStateGrid(0.1,50,20,0.4,0.3),0,0,1);
    const auto snapshot = ideal;
    auto id = MeasurementModel().observe(ideal,0);
    ASSERT_EQ(id.points.size(), 1000u);
    ASSERT_EQ(id.points.size(), ideal.points.size());
    EXPECT_EQ(std::memcmp(id.points.data(), ideal.points.data(), id.points.size()*sizeof(Point4D)), 0);
    ASSERT_EQ(id.imu.size(), ideal.imu.size());
    for (std::size_t i = 0; i < id.imu.size(); ++i) {
        EXPECT_EQ(id.imu[i].t, ideal.imu[i].t);
        EXPECT_EQ(id.imu[i].angular_rate_B, ideal.imu[i].angular_rate_B);
        EXPECT_EQ(id.imu[i].specific_force_B, ideal.imu[i].specific_force_B);
    }
    MeasurementConfig c;
    c.range_sigma = 0.1;
    c.doppler_sigma = 0.25;
    c.gyro_sigma = 0.02;
    c.dropout_probability = 1;
    auto noisy = MeasurementModel(c).observe(ideal,0);
    EXPECT_TRUE(noisy.points.empty());
    ASSERT_EQ(noisy.imu.size(), ideal.imu.size());
    ASSERT_FALSE(noisy.imu.empty());
    EXPECT_NE(noisy.imu[0].angular_rate_B, ideal.imu[0].angular_rate_B);
    EXPECT_EQ(ideal.imu[0].angular_rate_B, snapshot.imu[0].angular_rate_B);
    EXPECT_EQ(std::memcmp(ideal.truth.data(), snapshot.truth.data(), ideal.truth.size()*sizeof(Point4DGT)), 0);
}

TEST(Measurement, GaussianMomentsDropoutAndGeometry) {
    constexpr unsigned n = 100000;
    MeasurementConfig c;
    c.range_sigma = 0.04;
    c.doppler_sigma = 0.2;
    c.correlation = -0.65;
    c.dropout_probability = 0.2;
    const auto obs = MeasurementModel(c).observe(returns(n),77);
    const double m = static_cast<double>(obs.points.size());
    ASSERT_NEAR(m / n, 0.8, 0.006);
    double x = 0, y = 0, xx = 0, yy = 0, xy = 0, worst = 0;
    std::uint32_t next_id = 0;
    for (const auto& p : obs.points) {
        ASSERT_GE(p.ray_id, next_id);
        ASSERT_EQ(p.ring, p.ray_id % 7);
        next_id = p.ray_id + 1;
        const double a = (p.range - 10.0) / c.range_sigma;
        const double b = (p.doppler + 2.0) / c.doppler_sigma;
        x += a; y += b; xx += a*a; yy += b*b; xy += a*b;
        worst = std::max(worst, (Vec3(p.x,p.y,p.z) - Vec3(0.6,0.8,0)*p.range).norm());
    }
    const double sx = std::sqrt((xx - x*x/m)/(m-1));
    const double sy = std::sqrt((yy - y*y/m)/(m-1));
    const double rho = (xy - x*y/m)/((m-1)*sx*sy);
    std::cout << "kept=" << m << "/" << n << " sigma_range_m=" << sx*c.range_sigma
              << " sigma_doppler_mps=" << sy*c.doppler_sigma << " rho=" << rho
              << " geometry_max_m=" << worst << "\n";
    EXPECT_NEAR(x/m, 0, 0.02);
    EXPECT_NEAR(y/m, 0, 0.02);
    EXPECT_NEAR(sx, 1, 0.015);
    EXPECT_NEAR(sy, 1, 0.015);
    EXPECT_NEAR(rho, c.correlation, 0.01);
    EXPECT_LT(worst, 1.5e-6);
}

TEST(Measurement, RayKeysAndOutliers) {
    auto f = returns(512);
    MeasurementConfig c;
    c.range_sigma = 0.1;
    c.doppler_sigma = 0.1;
    c.correlation = 1;
    const auto ref = MeasurementModel(c).observe(f,17);
    ASSERT_EQ(ref.points.size(), 512u);
    f.truth.erase(f.truth.begin(), f.truth.begin()+127);
    const auto replay = MeasurementModel(c).observe(f,17);
    ASSERT_EQ(replay.points.size(), 385u);
    const auto bytes = replay.points.size()*sizeof(Point4D);
    EXPECT_EQ(std::memcmp(ref.points.data()+127,replay.points.data(),bytes), 0);
    const auto later = MeasurementModel(c).observe(f,18);
    ASSERT_EQ(later.points.size(), replay.points.size());
    EXPECT_NE(std::memcmp(later.points.data(),replay.points.data(),bytes), 0);
    auto other = c;
    ++other.seed;
    const auto reseeded = MeasurementModel(other).observe(f,17);
    ASSERT_EQ(reseeded.points.size(), replay.points.size());
    EXPECT_NE(std::memcmp(reseeded.points.data(),replay.points.data(),bytes), 0);
    c.outlier_probability = 1;
    c.outlier_scale = 4;
    const auto broad = MeasurementModel(c).observe(f,17);
    ASSERT_EQ(broad.points.size(), replay.points.size());
    for (std::size_t i = 0; i < broad.points.size(); ++i) {
        EXPECT_NEAR(broad.points[i].range - 10.0, (replay.points[i].range - 10.0)*4, 3e-6);
        EXPECT_NEAR(broad.points[i].doppler + 2.0, broad.points[i].range - 10.0, 1e-6);
    }
}

TEST(Measurement, QuantizationGateAndVelocityAmbiguity) {
    Frame f = returns(7);
    const double speeds[] = {5,-5,15,-16.5,4.875,-0.125,4.75};
    const double expected[] = {-5,-5,-5,3.5,-5,-0.25,4.75};
    for (unsigned i = 0; i < 7; ++i) f.truth[i].doppler = speeds[i];
    MeasurementConfig c;
    c.range_step = 3;
    c.doppler_step = 0.25;
    c.velocity_limit = 5;
    c.min_range = 9;
    auto obs = MeasurementModel(c).observe(f,3);
    ASSERT_EQ(obs.points.size(), 7u);
    for (unsigned i = 0; i < 7; ++i) {
        EXPECT_EQ(obs.points[i].range, 9);
        EXPECT_EQ(obs.points[i].doppler, expected[i]);
    }
    c.min_range = 9.01;
    EXPECT_TRUE(MeasurementModel(c).observe(f,3).points.empty());
    c.min_range = 0;
    c.doppler_step = 0;
    f.truth[0].doppler = std::nextafter(5.0, 0.0);
    auto near = MeasurementModel(c).observe(f,3);
    ASSERT_FALSE(near.points.empty());
    EXPECT_LT(near.points.front().doppler, 5.0);
    EXPECT_GT(near.points.front().doppler, 4.99);
}

TEST(Measurement, ImuBiasClockWalkAndReplay) {
    MeasurementConfig c;
    c.accel_bias = Vec3(0.1,0.2,-0.3);
    c.gyro_bias = Vec3(-0.01,0,0.01);
    c.imu_time_offset = -0.007;
    c.accel_walk = 0.03;
    c.gyro_walk = 0.002;
    Frame full;
    const auto fixed = AnalyticTrajectorySE3::constantVelocity(Vec3::Zero(), Vec3::Zero());
    full.imu = ImuSimulator::batch(fixed,0.0,100.0,200.0);
    MeasurementModel model(c);
    const auto ref = model.observe(full,0);
    ASSERT_EQ(ref.imu.size(),20000u);
    EXPECT_EQ(ref.imu[0].specific_force_B, full.imu[0].specific_force_B + c.accel_bias);
    EXPECT_EQ(ref.imu[0].angular_rate_B, c.gyro_bias);
    EXPECT_EQ(ref.imu[0].t, c.imu_time_offset);
    double a2 = 0, w2 = 0;
    for (std::size_t i = 1; i < ref.imu.size(); ++i) {
        a2 += (ref.imu[i].specific_force_B - ref.imu[i-1].specific_force_B).squaredNorm();
        w2 += (ref.imu[i].angular_rate_B - ref.imu[i-1].angular_rate_B).squaredNorm();
    }
    const double elapsed = full.imu.back().t - full.imu.front().t;
    EXPECT_NEAR(std::sqrt(a2 / (3 * elapsed)) / c.accel_walk,1,0.02);
    EXPECT_NEAR(std::sqrt(w2 / (3 * elapsed)) / c.gyro_walk,1,0.02);
    model.reset();
    Frame first, rest;
    first.imu.assign(full.imu.begin(),full.imu.begin()+71);
    rest.imu.assign(full.imu.begin()+71,full.imu.end());
    model.observe(first,0);
    Frame invalid;
    invalid.imu = {rest.imu.front(),rest.imu.front()};
    EXPECT_THROW(model.observe(invalid,1),std::invalid_argument);
    const auto replay = model.observe(rest,1);
    ASSERT_EQ(replay.imu.size(),rest.imu.size());
    for (std::size_t i = 0; i < replay.imu.size(); ++i) {
        ASSERT_EQ(replay.imu[i].specific_force_B,ref.imu[i+71].specific_force_B);
        ASSERT_EQ(replay.imu[i].angular_rate_B,ref.imu[i+71].angular_rate_B);
    }

    // Enabling white noise must not change the underlying random-walk path.
    c.accel_sigma = 0.05;
    c.gyro_sigma = 0.001;
    const auto with_white = MeasurementModel(c).observe(full,0);
    ASSERT_EQ(with_white.imu.size(),ref.imu.size());
    a2 = w2 = 0;
    for (std::size_t i = 0; i < ref.imu.size(); ++i) {
        a2 += (with_white.imu[i].specific_force_B - ref.imu[i].specific_force_B).squaredNorm();
        w2 += (with_white.imu[i].angular_rate_B - ref.imu[i].angular_rate_B).squaredNorm();
    }
    EXPECT_NEAR(std::sqrt(a2 / (3*ref.imu.size())) / c.accel_sigma,1,0.02);
    EXPECT_NEAR(std::sqrt(w2 / (3*ref.imu.size())) / c.gyro_sigma,1,0.02);
}

TEST(Measurement, RejectInvalidSettingsAndInputs) {
    MeasurementConfig c;
    c.correlation = 1.01;
    EXPECT_THROW((void)MeasurementModel(c), std::invalid_argument);
    c.correlation = -1.0;
    c.outlier_probability = -0.01;
    EXPECT_THROW((void)MeasurementModel(c), std::invalid_argument);
    c.outlier_probability = 0;
    c.accel_walk = std::numeric_limits<double>::quiet_NaN();
    EXPECT_THROW((void)MeasurementModel(c), std::invalid_argument);
    c.accel_walk = 0;
    c.min_range = c.max_range;
    EXPECT_THROW((void)MeasurementModel(c), std::invalid_argument);
    auto bad = returns(1);
    bad.truth[0].doppler = std::numeric_limits<double>::infinity();
    EXPECT_THROW(MeasurementModel().observe(bad,0), std::invalid_argument);
}
}  // namespace
}  // namespace fmcwsim
